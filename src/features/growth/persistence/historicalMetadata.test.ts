import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthHistoricalEventSchema,
} from "@/lib/validation/growth/history";

import {
  compareGrowthEventSequence,
  sortGrowthEventsByOccurrence,
  sortGrowthEventsByRecording,
} from "@/features/growth/shared/historyOrdering";

import {
  createGrowthHistoricalEventMetadata,
} from "./historicalMetadata";

const occurredAt =
  "2026-12-10T10:00:00.000Z";

const recordedAt =
  "2026-12-11T12:00:00.000Z";

const input = {
  documentId: "event-1",
  userId: "user-1",
  entityId: "skill-1",
  operationId: "operation-1",
  occurredAt,
  recordedAt,
  previousSequence: undefined,
};

function expectDomainError(
  action: () => unknown,
  code: GrowthDomainError["code"],
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Metadata construction
========================================================= */

describe("Growth historical event metadata", () => {
  it("constructs complete historical metadata", () => {
    expect(
      createGrowthHistoricalEventMetadata(input),
    ).toEqual({
      id: input.documentId,
      userId: input.userId,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      entityId: input.entityId,
      sequence: 1,
      occurredAt,
      recordedAt,
      operationId: input.operationId,
    });
  });

  it("produces valid historical event metadata", () => {
    expect(
      growthHistoricalEventSchema.safeParse(
        createGrowthHistoricalEventMetadata(input),
      ).success,
    ).toBe(true);
  });

  it("assigns the current schema version", () => {
    expect(
      createGrowthHistoricalEventMetadata(input)
        .schemaVersion,
    ).toBe(GROWTH_SCHEMA_VERSION);
  });

  it("preserves historical document identity", () => {
    expect(
      createGrowthHistoricalEventMetadata(input).id,
    ).toBe(input.documentId);
  });

  it("preserves ownership", () => {
    expect(
      createGrowthHistoricalEventMetadata(input).userId,
    ).toBe(input.userId);
  });

  it("preserves the authoritative entity reference", () => {
    expect(
      createGrowthHistoricalEventMetadata(input).entityId,
    ).toBe(input.entityId);
  });

  it("preserves operation identity", () => {
    expect(
      createGrowthHistoricalEventMetadata(input)
        .operationId,
    ).toBe(input.operationId);
  });

  it("returns only historical metadata fields", () => {
    expect(
      Object.keys(
        createGrowthHistoricalEventMetadata(input),
      ).sort(),
    ).toEqual([
      "entityId",
      "id",
      "occurredAt",
      "operationId",
      "recordedAt",
      "schemaVersion",
      "sequence",
      "userId",
    ]);
  });
});

/* =========================================================
   Identity validation
========================================================= */

describe("Growth historical event identity", () => {
  const fields = [
    "documentId",
    "userId",
    "entityId",
    "operationId",
  ] as const;

  const invalidIdentifiers = [
    "",
    " ",
    " leading",
    "trailing ",
    ".",
    "..",
    "parent/child",
    "__reserved__",
    "control\u0000character",
    "a".repeat(
      GROWTH_VALIDATION_LIMITS.entityIdLength + 1,
    ),
    null,
    undefined,
    123,
    true,
    {},
    [],
  ];

  describe.each(fields)(
    "%s validation",
    (field) => {
      it.each(
        invalidIdentifiers.map((value) => ({ value })),
      )("rejects invalid identifier $value", ({ value }) => {
        expectDomainError(
          () => createGrowthHistoricalEventMetadata({
            ...input,
            [field]: value,
          }),
          "INTEGRITY_ERROR",
        );
      });
    },
  );
});

/* =========================================================
   Sequence allocation
========================================================= */

describe("Growth historical event sequences", () => {
  it("starts an empty event stream at one", () => {
    expect(
      createGrowthHistoricalEventMetadata(input)
        .sequence,
    ).toBe(1);
  });

  it.each([1, 2, 5, 100, 10000])(
    "advances sequence %i exactly once",
    (previousSequence) => {
      expect(
        createGrowthHistoricalEventMetadata({
          ...input,
          previousSequence,
        }).sequence,
      ).toBe(previousSequence + 1);
    },
  );

  it("permits the maximum supported sequence", () => {
    expect(
      createGrowthHistoricalEventMetadata({
        ...input,
        previousSequence:
          GROWTH_VALIDATION_LIMITS.maximumSequence - 1,
      }).sequence,
    ).toBe(
      GROWTH_VALIDATION_LIMITS.maximumSequence,
    );
  });

  it("rejects sequence exhaustion", () => {
    expectDomainError(
      () => createGrowthHistoricalEventMetadata({
        ...input,
        previousSequence:
          GROWTH_VALIDATION_LIMITS.maximumSequence,
      }),
      "LIMIT_EXCEEDED",
    );
  });

  it.each(
    [
      null,
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      true,
      {},
      [],
    ].map((value) => ({ value })),
  )("rejects invalid sequence $value", ({ value }) => {
    expectDomainError(
      () => createGrowthHistoricalEventMetadata({
        ...input,
        previousSequence: value as number,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("allocates consecutive sequences without gaps", () => {
    let previousSequence: number | undefined;

    for (let index = 1; index <= 1000; index++) {
      const event =
        createGrowthHistoricalEventMetadata({
          ...input,
          documentId: `event-${index}`,
          operationId: `operation-${index}`,
          previousSequence,
        });

      expect(event.sequence).toBe(index);

      previousSequence = event.sequence;
    }
  });

  it("does not maintain hidden sequence state", () => {
    for (let index = 0; index < 100; index++) {
      expect(
        createGrowthHistoricalEventMetadata({
          ...input,
          previousSequence: 10,
        }).sequence,
      ).toBe(11);
    }
  });
});

/* =========================================================
   Historical timestamps
========================================================= */

describe("Growth historical event timestamps", () => {
  it("preserves retrospective occurrence time", () => {
    const event =
      createGrowthHistoricalEventMetadata(input);

    expect(event.occurredAt).toBe(occurredAt);
    expect(event.recordedAt).toBe(recordedAt);

    expect(event.occurredAt < event.recordedAt)
      .toBe(true);
  });

  it("permits equal occurrence and recording timestamps", () => {
    const event =
      createGrowthHistoricalEventMetadata({
        ...input,
        occurredAt: recordedAt,
      });

    expect(event.occurredAt)
      .toBe(event.recordedAt);
  });

  it("preserves an occurrence later than recording time", () => {
    const future =
      "2026-12-12T12:00:00.000Z";

    const event =
      createGrowthHistoricalEventMetadata({
        ...input,
        occurredAt: future,
      });

    expect(event.occurredAt).toBe(future);
  });

  const invalidTimestamps = [
    "",
    "invalid",
    "2026-12-11",
    "2026-12-11T12:00:00Z",
    "2026-12-11T13:00:00.000+01:00",
    "2026-02-30T12:00:00.000Z",
    "0000-01-01T00:00:00.000Z",
    null,
    123,
    true,
    {},
    [],
    new Date(recordedAt),
  ];

  describe.each([
    "occurredAt",
    "recordedAt",
  ] as const)("%s validation", (field) => {
    it.each(
      invalidTimestamps.map((value) => ({ value })),
    )("rejects invalid timestamp $value", ({ value }) => {
      expectDomainError(
        () => createGrowthHistoricalEventMetadata({
          ...input,
          [field]: value,
        }),
        "INTEGRITY_ERROR",
      );
    });
  });

  it("rejects missing occurrence time", () => {
    expectDomainError(
      () => createGrowthHistoricalEventMetadata({
        ...input,
        occurredAt: undefined as unknown as string,
      }),
      "INTEGRITY_ERROR",
    );
  });

  it("uses the trusted clock when recording time is omitted", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date(recordedAt));

      const event =
        createGrowthHistoricalEventMetadata({
          ...input,
          recordedAt: undefined,
        });

      expect(event.recordedAt).toBe(recordedAt);
    } finally {
      vi.useRealTimers();
    }
  });
});

/* =========================================================
   Historical ordering integration
========================================================= */

describe("Growth historical event ordering integration", () => {
  const first =
    createGrowthHistoricalEventMetadata({
      ...input,
      occurredAt: "2026-12-10T10:00:00.000Z",
      recordedAt: "2026-12-11T10:00:00.000Z",
    });

  const second =
    createGrowthHistoricalEventMetadata({
      ...input,
      documentId: "event-2",
      operationId: "operation-2",
      occurredAt: "2026-12-01T10:00:00.000Z",
      recordedAt: "2026-12-11T11:00:00.000Z",
      previousSequence: first.sequence,
    });

  it("allocates sequences independently of occurrence time", () => {
    expect(first.sequence).toBe(1);
    expect(second.sequence).toBe(2);

    expect(second.occurredAt < first.occurredAt)
      .toBe(true);
  });

  it("orders retrospective entries by occurrence", () => {
    expect(
      sortGrowthEventsByOccurrence([first, second])
        .map((event) => event.id),
    ).toEqual([
      second.id,
      first.id,
    ]);
  });

  it("orders entries independently by recording time", () => {
    expect(
      sortGrowthEventsByRecording([second, first])
        .map((event) => event.id),
    ).toEqual([
      first.id,
      second.id,
    ]);
  });

  it("preserves authoritative sequence ordering", () => {
    expect(
      compareGrowthEventSequence(first, second),
    ).toBe(-1);
  });

  it("does not mutate the supplied historical collection", () => {
    const events =
      Object.freeze([first, second]);

    sortGrowthEventsByOccurrence(events);
    sortGrowthEventsByRecording(events);

    expect(events).toEqual([first, second]);
  });
});

/* =========================================================
   Metadata protection and immutability
========================================================= */

describe("Growth historical metadata protection", () => {
  it("ignores injected replacement metadata", () => {
    const supplied = {
      ...input,
      id: "injected-id",
      schemaVersion: 999,
      sequence: 999,
      version: 999,
      createdAt: recordedAt,
      updatedAt: recordedAt,
    };

    const event =
      createGrowthHistoricalEventMetadata(supplied);

    expect(event.id).toBe(input.documentId);

    expect(event.schemaVersion)
      .toBe(GROWTH_SCHEMA_VERSION);

    expect(event.sequence).toBe(1);

    expect(event).not.toHaveProperty("version");
    expect(event).not.toHaveProperty("createdAt");
    expect(event).not.toHaveProperty("updatedAt");
  });

  it("does not mutate the input", () => {
    const frozen =
      Object.freeze({ ...input });

    expect(() =>
      createGrowthHistoricalEventMetadata(frozen),
    ).not.toThrow();

    expect(frozen).toEqual(input);
  });

  it("returns independent metadata objects", () => {
    const first =
      createGrowthHistoricalEventMetadata(input);

    const second =
      createGrowthHistoricalEventMetadata(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it("produces deterministic results with fixed inputs", () => {
    const expected =
      createGrowthHistoricalEventMetadata(input);

    for (let index = 0; index < 100; index++) {
      expect(
        createGrowthHistoricalEventMetadata(input),
      ).toEqual(expected);
    }
  });
});
