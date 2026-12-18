import { describe, expect, it } from "vitest";

import type {
  GrowthPracticeSession,
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  buildPracticeRecordRequest,
  buildPracticeStartTimerRequest,
  buildPracticeCorrectionRequest,
  buildPracticeTimerRequest,
  createPracticeDraft,
  getPracticeSessionChanges,
  isPracticeDraftDirty,
} from "./practiceEditorRequests";

const operationId =
  "11111111-1111-4111-8111-111111111111";

function draft() {
  return {
    ...createPracticeDraft(
      undefined,
      new Date(2026, 11, 18, 12),
    ),
    title: "Guitar practice",
  };
}

function session(): GrowthPracticeSession {
  return {
    id: "session-1",
    userId: "user-1",
    schemaVersion: 1,
    version: 3,
    createdAt: "2026-12-18T10:30:00.123Z",
    updatedAt: "2026-12-18T10:30:00.123Z",
    revisionNumber: 3,
    currentRevisionId: "revision-3",
    title: "Guitar practice",
    status: "recorded",
    source: "manual",
    tagIds: [],
    skillIds: [],
    startedAt: "2026-12-18T10:00:00.123Z",
    endedAt: "2026-12-18T10:30:00.123Z",
    durationMs: 1800000,
  };
}

describe("practice editor requests", () => {
  it("builds a valid manual recording request", () => {
    const result = buildPracticeRecordRequest(
      draft(),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.durationMs)
        .toBe(1800000);
    }
  });

  it("rejects practice exceeding elapsed time", () => {
    expect(
      buildPracticeRecordRequest(
        {
          ...draft(),
          durationMinutes: "90",
        },
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects an empty duration", () => {
    expect(
      buildPracticeRecordRequest(
        {
          ...draft(),
          durationMinutes: "",
        },
        operationId,
      ).success,
    ).toBe(false);
  });

  it("does not include manual timestamps in timer creation", () => {
    const result = buildPracticeStartTimerRequest(
      draft(),
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload)
        .not.toHaveProperty("startedAt");

      expect(result.data.payload)
        .not.toHaveProperty("durationMs");
    }
  });

  it("preserves unchanged historical timestamps", () => {
    const original = session();

    expect(
      getPracticeSessionChanges(
        original,
        createPracticeDraft(original),
      ),
    ).toEqual({});
  });

  it("submits only changed correction fields", () => {
    const original = session();

    const result = buildPracticeCorrectionRequest(
      original,
      {
        ...createPracticeDraft(original),
        title: "Acoustic guitar practice",
      },
      "",
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.changes).toEqual({
        title: "Acoustic guitar practice",
      });

      expect(result.data.payload.expectedVersion)
        .toBe(3);
    }
  });

  it("detects unsaved changes", () => {
    const initial = draft();

    expect(
      isPracticeDraftDirty(initial, initial),
    ).toBe(false);

    expect(
      isPracticeDraftDirty(initial, {
        ...initial,
        notes: "New notes",
      }),
    ).toBe(true);
  });

  it("ignores association ordering", () => {
    const initial = {
      ...draft(),
      skillIds: ["skill-1", "skill-2"],
    };

    expect(
      isPracticeDraftDirty(initial, {
        ...initial,
        skillIds: ["skill-2", "skill-1"],
      }),
    ).toBe(false);
  });

  it("uses the actual timer identity and version", () => {
    const timer = {
      id: "current",
      timerId: "timer-123",
      version: 4,
      status: "running",
    } as GrowthPracticeTimer;

    const result = buildPracticeTimerRequest(
      timer,
      "pause",
      undefined,
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload).toEqual({
        timerId: "timer-123",
        expectedVersion: 4,
      });
    }
  });
});
