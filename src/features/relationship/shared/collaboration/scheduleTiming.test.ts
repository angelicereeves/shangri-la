import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createTestDailyScheduleRecord,
} from "@/features/schedule/testing/fixtures";

import {
  collaborativeScheduleTimingSchema,
  getTimingStateFingerprint,
  normalizeCollaborativeTiming,
} from "./scheduleTiming";

import {
  buildCollaborativeTimingCandidate,
} from "./scheduleTimingCandidate";

const now = "2026-12-28T14:00:00.000Z";

function createFixture() {
  const record = createTestDailyScheduleRecord();

  const existing = record.activities[0];

  const payload = {
    occurrenceId: existing.activity.occurrenceId,

    expectedTimingFingerprint:
      getTimingStateFingerprint(
        existing.activity.timing,
      ),

    timing: {
      mode: "flexible" as const,
      durationMinutes: 90,
    },
  };

  return {
    existing,
    payload,
  };
}

describe("collaborative Schedule timing contracts", () => {
  it.each([
    {
      mode: "fixed",
      startTime: "08:00",
      endTime: "09:30",
    },
    {
      mode: "fixed",
      startTime: "23:00",
      endTime: "01:00",
      endsNextDay: true,
    },
    {
      mode: "flexible",
      durationMinutes: 45,
    },
    {
      mode: "all-day",
    },
  ])("accepts valid timing: %j", (timing) => {
    const { payload } = createFixture();

    expect(
      collaborativeScheduleTimingSchema.safeParse({
        ...payload,
        timing,
      }).success,
    ).toBe(true);
  });

  it.each([
    {
      mode: "fixed",
      startTime: "09:00",
    },
    {
      mode: "fixed",
      startTime: "09:00",
      endTime: "08:00",
    },
    {
      mode: "flexible",
      durationMinutes: 0,
    },
    {
      mode: "all-day",
      durationMinutes: 30,
    },
    {
      mode: "flexible",
      durationMinutes: 30,
      startTime: "09:00",
    },
  ])("rejects invalid timing: %j", (timing) => {
    const { payload } = createFixture();

    expect(
      collaborativeScheduleTimingSchema.safeParse({
        ...payload,
        timing,
      }).success,
    ).toBe(false);
  });

  it("rejects protected field injection", () => {
    const { payload } = createFixture();

    expect(
      collaborativeScheduleTimingSchema.safeParse({
        ...payload,
        notes: "Unauthorized notes",
        userId: "different-owner",
      }).success,
    ).toBe(false);
  });

  it("requires a concurrency fingerprint", () => {
    const { payload } = createFixture();

    expect(
      collaborativeScheduleTimingSchema.safeParse({
        ...payload,
        expectedTimingFingerprint: undefined,
      }).success,
    ).toBe(false);
  });

  it("normalizes overnight activity duration", () => {
    expect(
      normalizeCollaborativeTiming({
        mode: "fixed",
        startTime: "23:00",
        endTime: "01:00",
        endsNextDay: true,
      }).durationMinutes,
    ).toBe(120);
  });

  it("treats equivalent fixed timing consistently", () => {
    expect(
      getTimingStateFingerprint({
        mode: "fixed",
        startTime: "08:00",
        endTime: "09:00",
      }),
    ).toBe(
      getTimingStateFingerprint({
        mode: "fixed",
        startTime: "08:00",
        endTime: "09:00",
        durationMinutes: 60,
        endsNextDay: false,
      }),
    );
  });
});

describe("collaborative Schedule timing candidates", () => {
  it("updates timing without changing progress or identity", () => {
    const { existing, payload } = createFixture();

    const result =
      buildCollaborativeTimingCandidate(
        existing,
        payload,
        now,
      );

    expect(result.changed).toBe(true);

    expect(result.activity.activity.timing)
      .toEqual(payload.timing);

    expect(result.activity.progress)
      .toEqual(existing.progress);

    expect(result.activity.activity.id)
      .toBe(existing.activity.id);

    expect(result.activity.activity.occurrenceId)
      .toBe(existing.activity.occurrenceId);

    expect(result.activity.activity.sourceActivityId)
      .toBe(existing.activity.sourceActivityId);

    expect(result.activity.activity.sourceTemplateId)
      .toBe(existing.activity.sourceTemplateId);
  });

  it("preserves private activity and progress notes", () => {
    const { existing, payload } = createFixture();

    existing.activity.notes = "Private activity notes";
    existing.progress.notes = "Private progress notes";

    const result =
      buildCollaborativeTimingCandidate(
        existing,
        payload,
        now,
      );

    expect(result.activity.activity.notes)
      .toBe("Private activity notes");

    expect(result.activity.progress.notes)
      .toBe("Private progress notes");
  });

  it("does not mutate the original activity", () => {
    const { existing, payload } = createFixture();

    const before = structuredClone(existing);

    buildCollaborativeTimingCandidate(
      existing,
      payload,
      now,
    );

    expect(existing).toEqual(before);
  });

  it("rejects stale timing fingerprints", () => {
    const { existing, payload } = createFixture();

    expect(() =>
      buildCollaborativeTimingCandidate(
        existing,
        {
          ...payload,
          expectedTimingFingerprint: "stale",
        },
        now,
      ),
    ).toThrow();
  });

  it("rejects mismatched occurrences", () => {
    const { existing, payload } = createFixture();

    expect(() =>
      buildCollaborativeTimingCandidate(
        existing,
        {
          ...payload,
          occurrenceId: "different-occurrence",
        },
        now,
      ),
    ).toThrow();
  });

  it("rejects linked activities", () => {
    const { existing, payload } = createFixture();

    existing.activity.link = {
      feature: "habits",
      entityType: "habit",
      entityId: "private-habit",
      autoComplete: true,
    };

    expect(() =>
      buildCollaborativeTimingCandidate(
        existing,
        payload,
        now,
      ),
    ).toThrow();
  });

  it("rejects linked progress records", () => {
    const { existing, payload } = createFixture();

    existing.progress.linkedRecordId =
      "private-record";

    expect(() =>
      buildCollaborativeTimingCandidate(
        existing,
        payload,
        now,
      ),
    ).toThrow();
  });

  it("rejects activities with reminders", () => {
    const { existing, payload } = createFixture();

    existing.activity.reminder = {
      enabled: true,
      minutesBefore: 15,
    };

    expect(() =>
      buildCollaborativeTimingCandidate(
        existing,
        payload,
        now,
      ),
    ).toThrow();
  });

  it("returns a no-op for equivalent timing", () => {
    const { existing, payload } = createFixture();

    const result =
      buildCollaborativeTimingCandidate(
        existing,
        {
          ...payload,
          timing: existing.activity.timing,
        },
        now,
      );

    expect(result.changed).toBe(false);
    expect(result.activity).toEqual(existing);
  });
});
