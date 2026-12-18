import { describe, expect, it } from "vitest";

import type {
  GrowthHistoricalEvent,
} from "@/types/growth/history";

import {
  compareGrowthEventOccurrence,
  compareGrowthEventRecording,
  compareGrowthEventSequence,
  sortGrowthEventsByOccurrence,
  sortGrowthEventsByRecording,
} from "./historyOrdering";

function createEvent(
  overrides: Partial<GrowthHistoricalEvent> = {},
): GrowthHistoricalEvent {
  return {
    id: "event-1",
    userId: "user-1",
    schemaVersion: 1,
    entityId: "entity-1",
    sequence: 1,
    occurredAt: "2026-12-10T10:00:00.000Z",
    recordedAt: "2026-12-11T10:00:00.000Z",
    operationId: "operation-1",
    ...overrides,
  };
}

describe("Growth historical ordering", () => {
  it("orders events by actual occurrence", () => {
    const first = createEvent();

    const second = createEvent({
      id: "event-2",
      occurredAt: "2026-12-11T10:00:00.000Z",
    });

    expect(
      compareGrowthEventOccurrence(first, second),
    ).toBeLessThan(0);
  });

  it("handles retrospective historical recording", () => {
    const first = createEvent({
      occurredAt: "2026-12-10T10:00:00.000Z",
      recordedAt: "2026-12-10T11:00:00.000Z",
    });

    const second = createEvent({
      id: "event-2",
      sequence: 2,
      occurredAt: "2026-12-01T10:00:00.000Z",
      recordedAt: "2026-12-11T11:00:00.000Z",
    });

    expect(
      compareGrowthEventOccurrence(first, second),
    ).toBeGreaterThan(0);

    expect(
      compareGrowthEventRecording(first, second),
    ).toBeLessThan(0);
  });

  it("uses recording time to break occurrence ties", () => {
    const first = createEvent();

    const second = createEvent({
      id: "event-2",
      recordedAt: "2026-12-11T11:00:00.000Z",
    });

    expect(
      compareGrowthEventOccurrence(first, second),
    ).toBeLessThan(0);
  });

  it("uses identifiers to break timestamp ties", () => {
    const first = createEvent({ id: "event-a" });
    const second = createEvent({ id: "event-b" });

    expect(
      compareGrowthEventOccurrence(first, second),
    ).toBeLessThan(0);

    expect(
      compareGrowthEventRecording(first, second),
    ).toBeLessThan(0);
  });

  it("compares equivalent timezone offsets consistently", () => {
    const first = createEvent({
      occurredAt: "2026-12-10T10:00:00.000Z",
    });

    const second = createEvent({
      occurredAt: "2026-12-10T11:00:00.000+01:00",
    });

    expect(
      compareGrowthEventOccurrence(first, second),
    ).toBe(0);
  });

  it("compares identical events equally", () => {
    const event = createEvent();

    expect(
      compareGrowthEventOccurrence(event, event),
    ).toBe(0);

    expect(
      compareGrowthEventRecording(event, event),
    ).toBe(0);

    expect(
      compareGrowthEventSequence(event, event),
    ).toBe(0);
  });

  it("rejects invalid occurrence timestamps", () => {
    const invalid = createEvent({
      occurredAt: "invalid",
    });

    expect(() =>
      compareGrowthEventOccurrence(
        invalid,
        createEvent(),
      ),
    ).toThrow(RangeError);
  });

  it("rejects invalid recording timestamps", () => {
    const invalid = createEvent({
      recordedAt: "invalid",
    });

    expect(() =>
      compareGrowthEventRecording(
        invalid,
        createEvent(),
      ),
    ).toThrow(RangeError);
  });

  it("orders sequences independently of occurrence", () => {
    const first = createEvent({
      sequence: 1,
    });

    const second = createEvent({
      id: "event-2",
      sequence: 2,
      occurredAt: "2026-12-01T10:00:00.000Z",
    });

    expect(
      compareGrowthEventSequence(first, second),
    ).toBeLessThan(0);
  });

  it("rejects sequence comparison across users", () => {
    expect(() =>
      compareGrowthEventSequence(
        createEvent(),
        createEvent({ userId: "different-user" }),
      ),
    ).toThrow();
  });

  it("rejects sequence comparison across entities", () => {
    expect(() =>
      compareGrowthEventSequence(
        createEvent(),
        createEvent({ entityId: "different-entity" }),
      ),
    ).toThrow();
  });

  it("sorts occurrence history without mutation", () => {
    const first = createEvent({
      id: "event-1",
    });

    const second = createEvent({
      id: "event-2",
      occurredAt: "2026-12-01T10:00:00.000Z",
    });

    const events = Object.freeze([first, second]);

    expect(
      sortGrowthEventsByOccurrence(events),
    ).toEqual([second, first]);

    expect(events).toEqual([first, second]);
  });

  it("sorts recording history without mutation", () => {
    const first = createEvent({
      id: "event-1",
      recordedAt: "2026-12-11T12:00:00.000Z",
    });

    const second = createEvent({
      id: "event-2",
      recordedAt: "2026-12-11T11:00:00.000Z",
    });

    const events = Object.freeze([first, second]);

    expect(
      sortGrowthEventsByRecording(events),
    ).toEqual([second, first]);

    expect(events).toEqual([first, second]);
  });

  it("handles empty histories", () => {
    expect(
      sortGrowthEventsByOccurrence([]),
    ).toEqual([]);

    expect(
      sortGrowthEventsByRecording([]),
    ).toEqual([]);
  });

  it("preserves domain-specific event fields", () => {
    const event = {
      ...createEvent(),
      eventType: "completed" as const,
    };

    const result =
      sortGrowthEventsByOccurrence([event]);

    expect(result[0].eventType).toBe("completed");
  });

  it("produces deterministic ordering across input permutations", () => {
    const first = createEvent({ id: "event-a" });
    const second = createEvent({ id: "event-b" });
    const third = createEvent({ id: "event-c" });

    const expected = [first, second, third];

    expect(
      sortGrowthEventsByOccurrence([
        third, first, second,
      ]),
    ).toEqual(expected);

    expect(
      sortGrowthEventsByOccurrence([
        second, third, first,
      ]),
    ).toEqual(expected);
  });
});
