import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createTestHabit,
  createTestHabitRecord,
  createTestHabitRevision,
} from "@/features/habits/testing/fixtures";
import { projectHabitSharedContent } from "./habitProjections";

describe("Habit shared projection", () => {
  it("exposes bounded progress data without private record fields", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();
    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      notes: "private note",
      value: 1,
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      new Date("2026-12-04T10:00:00.000Z"),
    );

    expect(projection.currentDay).toMatchObject({
      dateKey: "2026-12-04",
      value: 1,
    });
    expect(projection.recentHistory).toEqual([
      {
        dateKey: "2026-12-04",
        effectiveTracking: { type: "boolean" },
        value: 1,
        expectedRecord: {
          version: expect.any(Number),
          createdAt: expect.any(String),
        },
        recordEditable: true,
      },
    ]);

    expect(projection.currentDay).toMatchObject({
      expectedRecord: {
        version: expect.any(Number),
        createdAt: expect.any(String),
      },
      recordEditable: true,
    });
    expect(projection.statistics).toMatchObject({
      historyStart: "2026-11-05",
      historyEnd: "2026-12-04",
      complete: false,
    });
    expect(JSON.stringify(projection)).not.toContain("private note");
    expect(JSON.stringify(projection)).not.toContain("deletion");
  });
});


describe("Habit projection concurrency hardening", () => {
  const now = new Date("2026-12-04T10:00:00.000Z");

  it("provides a null record identity when progress has not been recorded", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [],
      now,
    );

    expect(projection.currentDay).toMatchObject({
      expectedRecord: null,
      recordEditable: true,
    });

    expect(projection.recentHistory).toEqual([]);
  });

  it("exposes exact record concurrency without exposing private notes", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      notes: "PRIVATE_OWNER_NOTE",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      now,
    );

    expect(projection.currentDay).toMatchObject({
      expectedRecord: {
        version: record.version,
        createdAt: record.createdAt,
      },
    });

    expect(JSON.stringify(projection))
      .not.toContain("PRIVATE_OWNER_NOTE");
  });

  it("marks Schedule-origin records as non-editable", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      source: "schedule",
      notes: "PRIVATE_SCHEDULE_NOTE",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      now,
    );

    expect(projection.currentDay).toMatchObject({
      recordEditable: false,
    });

    expect(projection.recentHistory).toEqual([
      {
        dateKey: record.dateKey,
        effectiveTracking: { type: "boolean" },
        value: record.value,
        expectedRecord: {
          version: record.version,
          createdAt: record.createdAt,
        },
        recordEditable: false,
      },
    ]);

    expect(JSON.stringify(projection))
      .not.toContain("PRIVATE_SCHEDULE_NOTE");
  });
});
