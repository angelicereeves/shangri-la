import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  calculateGrowthTimerDuration,
  calculateGrowthTimerFinishDuration,
  pauseGrowthPracticeTimer,
  resumeGrowthPracticeTimer,
} from "./timerLogic";

const START = "2026-12-16T12:00:00.000Z";

function at(minutes: number): string {
  return new Date(
    Date.parse(START) + minutes * 60000,
  ).toISOString();
}

function timer(
  overrides: Partial<GrowthPracticeTimer> = {},
): GrowthPracticeTimer {
  return {
    id: "current",
    userId: "test-user",
    schemaVersion: 1,
    version: 1,
    createdAt: START,
    updatedAt: START,

    timerId: "timer-instance",
    title: "Guitar practice",
    tagIds: [],
    skillIds: [],

    startedAt: START,
    status: "running",
    accumulatedDurationMs: 0,
    runningSince: START,

    ...overrides,
  };
}

function pausedTimer(
  minutes = 20,
): GrowthPracticeTimer {
  return {
    ...pauseGrowthPracticeTimer(
      timer(),
      at(minutes),
    ),
    updatedAt: at(minutes),
    version: 2,
  };
}

describe("Growth practice timer logic", () => {
  it.each([
    [0, 0],
    [1, 60000],
    [15, 900000],
    [60, 3600000],
    [1440, 86400000],
  ])(
    "calculates %s minutes of running duration",
    (minutes, expected) => {
      expect(
        calculateGrowthTimerDuration(
          timer(),
          at(minutes),
        ),
      ).toBe(expected);
    },
  );

  it("preserves millisecond precision", () => {
    expect(
      calculateGrowthTimerDuration(
        timer(),
        "2026-12-16T12:00:00.123Z",
      ),
    ).toBe(123);
  });

  it("pauses and accumulates active duration", () => {
    const paused = pausedTimer();

    expect(paused.status).toBe("paused");

    expect(paused.accumulatedDurationMs)
      .toBe(1200000);

    expect(paused.runningSince)
      .toBeUndefined();
  });

  it("does not accumulate time while paused", () => {
    expect(
      calculateGrowthTimerDuration(
        pausedTimer(),
        at(90),
      ),
    ).toBe(1200000);
  });

  it("resumes without counting paused time", () => {
    const resumed = resumeGrowthPracticeTimer(
      pausedTimer(),
      at(35),
    );

    expect(resumed.status).toBe("running");

    expect(resumed.runningSince)
      .toBe(at(35));

    expect(resumed.accumulatedDurationMs)
      .toBe(1200000);

    expect(
      calculateGrowthTimerDuration(
        resumed,
        at(50),
      ),
    ).toBe(2100000);
  });

  it("supports multiple pause and resume intervals", () => {
    const firstPause = pausedTimer(20);

    const firstResume = {
      ...resumeGrowthPracticeTimer(
        firstPause,
        at(35),
      ),
      updatedAt: at(35),
      version: 3,
    };

    const secondPause = {
      ...pauseGrowthPracticeTimer(
        firstResume,
        at(50),
      ),
      updatedAt: at(50),
      version: 4,
    };

    const secondResume = {
      ...resumeGrowthPracticeTimer(
        secondPause,
        at(60),
      ),
      updatedAt: at(60),
      version: 5,
    };

    expect(
      calculateGrowthTimerFinishDuration(
        secondResume,
        at(70),
      ),
    ).toBe(45 * 60000);
  });

  it("finishes a paused timer using accumulated duration", () => {
    expect(
      calculateGrowthTimerFinishDuration(
        pausedTimer(),
        at(120),
      ),
    ).toBe(1200000);
  });

  it("rejects finishing a zero-duration timer", () => {
    expect(() =>
      calculateGrowthTimerFinishDuration(
        timer(),
        START,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INVALID_TRANSITION",
      }),
    );
  });

  it("rejects finishing a paused zero-duration timer", () => {
    expect(() =>
      calculateGrowthTimerFinishDuration(
        pausedTimer(0),
        at(30),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INVALID_TRANSITION",
      }),
    );
  });

  it("rejects pausing an already paused timer", () => {
    expect(() =>
      pauseGrowthPracticeTimer(
        pausedTimer(),
        at(30),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INVALID_TRANSITION",
      }),
    );
  });

  it("rejects resuming an already running timer", () => {
    expect(() =>
      resumeGrowthPracticeTimer(
        timer(),
        at(30),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INVALID_TRANSITION",
      }),
    );
  });

  it("rejects timestamps before the last update", () => {
    expect(() =>
      calculateGrowthTimerDuration(
        pausedTimer(20),
        at(10),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects a running timer without a running boundary", () => {
    const invalid = timer();

    delete invalid.runningSince;

    expect(() =>
      calculateGrowthTimerDuration(
        invalid,
        at(20),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects a paused timer with a running boundary", () => {
    expect(() =>
      calculateGrowthTimerDuration(
        {
          ...pausedTimer(),
          runningSince: START,
        },
        at(30),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects accumulated duration exceeding elapsed time", () => {
    expect(() =>
      calculateGrowthTimerDuration(
        timer({
          accumulatedDurationMs: 60000,
        }),
        at(10),
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("rejects negative accumulated duration", () => {
    expect(() =>
      calculateGrowthTimerDuration(
        timer({
          accumulatedDurationMs: -1,
        }),
        START,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });

  it("does not mutate the original timer when pausing", () => {
    const original = timer();
    const before = structuredClone(original);

    pauseGrowthPracticeTimer(
      original,
      at(20),
    );

    expect(original).toEqual(before);
  });

  it("does not mutate the original timer when resuming", () => {
    const original = pausedTimer();
    const before = structuredClone(original);

    resumeGrowthPracticeTimer(
      original,
      at(35),
    );

    expect(original).toEqual(before);
  });
});
