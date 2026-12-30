import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  SharedScheduleTiming,
} from "@/lib/validation/relationship/projections/schedule";

import {
  collaborativeScheduleTimingSchema,
  getTimingStateFingerprint,
  SCHEDULE_TIMING_OPERATION,
} from "../../shared/collaboration/scheduleTiming";

import {
  createScheduleTimingDraft,
  getSharedTimingFingerprint,
  parseSharedScheduleTiming,
  scheduleTimingPayloadSchema,
} from "./scheduleTimingPayload";

const fixedTiming = {
  mode: "fixed",
  startTime: "09:00",
  endTime: "10:00",
  durationMinutes: 60,
  endsNextDay: false,
} as const;

const overnightTiming = {
  mode: "fixed",
  startTime: "23:00",
  endTime: "01:00",
  durationMinutes: 120,
  endsNextDay: true,
} as const;

const flexibleTiming = {
  mode: "flexible",
  durationMinutes: 45,
} as const;

const allDayTiming = {
  mode: "all-day",
} as const;

const sharedFixedTiming: SharedScheduleTiming = {
  ...fixedTiming,
};

const sharedFlexibleTiming: SharedScheduleTiming = {
  mode: "flexible",
  startTime: null,
  endTime: null,
  durationMinutes: 45,
  endsNextDay: null,
};

const sharedAllDayTiming: SharedScheduleTiming = {
  mode: "all-day",
  startTime: null,
  endTime: null,
  durationMinutes: null,
  endsNextDay: null,
};

const expectedTimingFingerprint =
  getTimingStateFingerprint(fixedTiming);

const basePayload = {
  occurrenceId: "occurrence-1",
  expectedTimingFingerprint,
};

describe("canonical Schedule timing contract", () => {
  it("reuses the canonical payload schema", () => {
    expect(scheduleTimingPayloadSchema).toBe(
      collaborativeScheduleTimingSchema,
    );
  });

  it.each([
    fixedTiming,
    overnightTiming,
    flexibleTiming,
    allDayTiming,
  ])("accepts valid timing: %j", (timing) => {
    const draft = createScheduleTimingDraft({
      ...basePayload,
      timing,
    });

    expect(draft.operation).toBe(
      SCHEDULE_TIMING_OPERATION,
    );

    expect(
      collaborativeScheduleTimingSchema.safeParse(
        draft.payload,
      ).success,
    ).toBe(true);

    expect(draft.payload.occurrenceId).toBe(
      basePayload.occurrenceId,
    );

    expect(
      draft.payload.expectedTimingFingerprint,
    ).toBe(expectedTimingFingerprint);
  });

  it("normalizes fixed timing duration", () => {
    const draft = createScheduleTimingDraft({
      ...basePayload,
      timing: {
        mode: "fixed",
        startTime: "09:00",
        endTime: "10:30",
      },
    });

    expect(draft.payload.timing).toMatchObject({
      mode: "fixed",
      startTime: "09:00",
      endTime: "10:30",
      durationMinutes: 90,
    });
  });

  it("normalizes overnight timing duration", () => {
    const draft = createScheduleTimingDraft({
      ...basePayload,
      timing: {
        mode: "fixed",
        startTime: "23:30",
        endTime: "01:00",
        endsNextDay: true,
      },
    });

    expect(draft.payload.timing).toMatchObject({
      durationMinutes: 90,
      endsNextDay: true,
    });
  });

  it.each([
    1,
    30,
    60,
    1440,
  ])("accepts flexible duration %s", (durationMinutes) => {
    expect(
      scheduleTimingPayloadSchema.safeParse({
        ...basePayload,
        timing: {
          mode: "flexible",
          durationMinutes,
        },
      }).success,
    ).toBe(true);
  });

  it.each([
    -1,
    0,
    1.5,
    1441,
    NaN,
    Infinity,
    "30",
    null,
  ])("rejects invalid flexible duration %s", (durationMinutes) => {
    expect(
      scheduleTimingPayloadSchema.safeParse({
        ...basePayload,
        timing: {
          mode: "flexible",
          durationMinutes,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    { mode: "flexible" },
    { mode: "fixed" },
    {
      mode: "fixed",
      startTime: "09:00",
    },
    {
      mode: "fixed",
      startTime: "09:00",
      endTime: "09:00",
    },
    {
      mode: "fixed",
      startTime: "23:00",
      endTime: "01:00",
      endsNextDay: false,
    },
    {
      mode: "fixed",
      startTime: "09:00",
      endTime: "10:00",
      endsNextDay: true,
    },
    {
      mode: "fixed",
      startTime: "09:00",
      endTime: "10:00",
      durationMinutes: 30,
    },
    {
      mode: "fixed",
      startTime: "25:00",
      endTime: "26:00",
    },
    {
      mode: "flexible",
      durationMinutes: 30,
      startTime: "09:00",
    },
    {
      mode: "flexible",
      durationMinutes: 30,
      endsNextDay: true,
    },
    {
      mode: "all-day",
      startTime: "09:00",
    },
    {
      mode: "unknown",
    },
  ])("rejects invalid timing: %j", (timing) => {
    expect(
      scheduleTimingPayloadSchema.safeParse({
        ...basePayload,
        timing,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    "x".repeat(1025),
    null,
    undefined,
  ])("rejects invalid fingerprint %s", (fingerprint) => {
    expect(
      scheduleTimingPayloadSchema.safeParse({
        ...basePayload,
        expectedTimingFingerprint: fingerprint,
        timing: fixedTiming,
      }).success,
    ).toBe(false);
  });

  it.each([
    "notes",
    "link",
    "reminder",
    "linkedRecordId",
    "ownerUserId",
    "activityId",
    "dateKey",
    "progress",
    "finalizedAt",
  ])("rejects protected payload field %s", (field) => {
    expect(
      scheduleTimingPayloadSchema.safeParse({
        ...basePayload,
        timing: fixedTiming,
        [field]: "protected-value",
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported nested timing fields", () => {
    expect(
      scheduleTimingPayloadSchema.safeParse({
        ...basePayload,
        timing: {
          ...fixedTiming,
          reminder: true,
        },
      }).success,
    ).toBe(false);
  });
});

describe("shared timing fingerprint compatibility", () => {
  it("matches the backend fixed timing fingerprint", () => {
    expect(
      getSharedTimingFingerprint(sharedFixedTiming),
    ).toBe(
      getTimingStateFingerprint(fixedTiming),
    );
  });

  it("matches the backend overnight fingerprint", () => {
    expect(
      getSharedTimingFingerprint(overnightTiming),
    ).toBe(
      getTimingStateFingerprint(overnightTiming),
    );
  });

  it("matches the backend flexible timing fingerprint", () => {
    expect(
      getSharedTimingFingerprint(sharedFlexibleTiming),
    ).toBe(
      getTimingStateFingerprint(flexibleTiming),
    );
  });

  it("matches the backend all-day timing fingerprint", () => {
    expect(
      getSharedTimingFingerprint(sharedAllDayTiming),
    ).toBe(
      getTimingStateFingerprint(allDayTiming),
    );
  });

  it("converts nullable projection fields", () => {
    const timing = parseSharedScheduleTiming(
      sharedFlexibleTiming,
    );

    expect(timing.mode).toBe("flexible");
    expect(timing.durationMinutes).toBe(45);
    expect(timing.startTime).toBeUndefined();
    expect(timing.endTime).toBeUndefined();
    expect(timing.endsNextDay).toBeUndefined();
  });

  it("produces equivalent fingerprints for derived durations", () => {
    expect(
      getSharedTimingFingerprint({
        ...sharedFixedTiming,
        durationMinutes: null,
      }),
    ).toBe(
      getSharedTimingFingerprint(sharedFixedTiming),
    );
  });

  it("produces equivalent fingerprints for absent overnight flags", () => {
    expect(
      getSharedTimingFingerprint({
        ...sharedFixedTiming,
        endsNextDay: null,
      }),
    ).toBe(
      getSharedTimingFingerprint(sharedFixedTiming),
    );
  });

  it("detects changes to fixed timing", () => {
    expect(
      getSharedTimingFingerprint({
        ...sharedFixedTiming,
        endTime: "11:00",
        durationMinutes: 120,
      }),
    ).not.toBe(
      getSharedTimingFingerprint(sharedFixedTiming),
    );
  });

  it("detects changes to flexible duration", () => {
    expect(
      getSharedTimingFingerprint({
        ...sharedFlexibleTiming,
        durationMinutes: 90,
      }),
    ).not.toBe(
      getSharedTimingFingerprint(sharedFlexibleTiming),
    );
  });

  it("detects timing mode changes", () => {
    expect(
      getSharedTimingFingerprint(sharedAllDayTiming),
    ).not.toBe(
      getSharedTimingFingerprint(sharedFlexibleTiming),
    );
  });
});
