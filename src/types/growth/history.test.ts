import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import type {
  GrowthEntityId,
  GrowthOperationId,
  GrowthEventSequence,
} from "./common";

import {
  GROWTH_REVISION_ACTIONS,
  GROWTH_REVISION_ENTITY_TYPES,
} from "./history";

import type {
  GrowthHistoricalIdentity,
  GrowthHistoricalEvent,
  GrowthRevisionChain,
  GrowthRevisionEnvelope,
  GrowthRevisionPointer,
} from "./history";

describe("Growth historical contracts", () => {
  it("uses shared historical identity", () => {
    expectTypeOf<GrowthHistoricalEvent>()
      .toExtend<GrowthHistoricalIdentity>();
  });

  it("requires an authoritative entity identifier", () => {
    expectTypeOf<GrowthHistoricalEvent["entityId"]>()
      .toEqualTypeOf<GrowthEntityId>();
  });

  it("requires an operation identifier", () => {
    expectTypeOf<GrowthHistoricalEvent["operationId"]>()
      .toEqualTypeOf<GrowthOperationId>();
  });

  it("requires an event sequence", () => {
    expectTypeOf<GrowthHistoricalEvent["sequence"]>()
      .toEqualTypeOf<GrowthEventSequence>();
  });

  it("distinguishes occurrence and recording timestamps", () => {
    const event: GrowthHistoricalEvent = {
      id: "event-1",
      userId: "user-1",
      schemaVersion: 1,
      entityId: "entity-1",
      sequence: 1,
      operationId: "operation-1",
      occurredAt: "2026-12-01T10:00:00.000Z",
      recordedAt: "2026-12-11T10:00:00.000Z",
    };

    expect(event.occurredAt)
      .not.toBe(event.recordedAt);
  });

  it("protects historical metadata at compile time", () => {
    const verify = (event: GrowthHistoricalEvent) => {
      // @ts-expect-error Historical identity is immutable.
      event.id = "different";

      // @ts-expect-error Historical ownership is immutable.
      event.userId = "different";

      // @ts-expect-error Historical sequence is immutable.
      event.sequence = 2;

      // @ts-expect-error Historical occurrence is immutable.
      event.occurredAt = "2026-12-12T10:00:00.000Z";
    };

    expect(typeof verify).toBe("function");
  });

  it("defines supported revision actions", () => {
    expect(GROWTH_REVISION_ACTIONS).toEqual([
      "created",
      "corrected",
      "voided",
      "restored",
    ]);
  });

  it("defines unique revision-supported entity types", () => {
    expect(
      new Set(GROWTH_REVISION_ENTITY_TYPES).size,
    ).toBe(GROWTH_REVISION_ENTITY_TYPES.length);
  });

  it("starts initial revisions at revision one", () => {
    const revision: GrowthRevisionChain = {
      action: "created",
      revisionNumber: 1,
    };

    expect(revision.revisionNumber).toBe(1);
    expect(revision.previousRevisionId).toBeUndefined();
  });

  it("rejects incorrect initial revision numbers", () => {
    const verify = () => {
      // @ts-expect-error Initial revisions must start at one.
      const revision: GrowthRevisionChain = {
        action: "created",
        revisionNumber: 2,
      };

      return revision;
    };

    expect(typeof verify).toBe("function");
  });

  it("requires previous identifiers for later revisions", () => {
    const verify = () => {
      // @ts-expect-error Corrections require a previous revision.
      const revision: GrowthRevisionChain = {
        action: "corrected",
        revisionNumber: 2,
      };

      return revision;
    };

    expect(typeof verify).toBe("function");
  });

  it("supports linked subsequent revisions", () => {
    const revision: GrowthRevisionChain = {
      action: "corrected",
      revisionNumber: 2,
      previousRevisionId: "revision-1",
    };

    expect(revision.previousRevisionId)
      .toBe("revision-1");
  });

  it("supports entity-specific revision snapshots", () => {
    type PracticeRevision = GrowthRevisionEnvelope<
      "practice-session",
      {
        durationSeconds: number;
      }
    >;

    expectTypeOf<PracticeRevision["entityType"]>()
      .toEqualTypeOf<"practice-session">();

    expectTypeOf<PracticeRevision["snapshot"]>()
      .toEqualTypeOf<
        Readonly<{ durationSeconds: number }>
      >();
  });

  it("protects revision snapshots at compile time", () => {
    type PracticeRevision = GrowthRevisionEnvelope<
      "practice-session",
      {
        durationSeconds: number;
      }
    >;

    const verify = (revision: PracticeRevision) => {
      // @ts-expect-error Historical snapshot is immutable.
      revision.snapshot.durationSeconds = 120;

      // @ts-expect-error Historical revision cannot be reassigned.
      revision.revisionNumber = 3;
    };

    expect(typeof verify).toBe("function");
  });

  it("supports current revision pointers", () => {
    const pointer: GrowthRevisionPointer = {
      currentRevisionId: "revision-1",
      revisionNumber: 1,
    };

    pointer.currentRevisionId = "revision-2";
    pointer.revisionNumber = 2;

    expect(pointer.revisionNumber).toBe(2);
  });
});
