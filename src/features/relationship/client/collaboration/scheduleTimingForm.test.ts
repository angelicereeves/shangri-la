import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createTimingFormDraft,
  validateTimingFormDraft,
} from "./scheduleTimingForm";

describe("Schedule timing form", () => {
  it("creates valid default timing", () => {
    const result = validateTimingFormDraft(
      createTimingFormDraft(),
    );

    expect(result.success).toBe(true);
  });

  it("initializes existing shared timing", () => {
    expect(
      createTimingFormDraft({
        mode: "fixed",
        startTime: "23:00",
        endTime: "01:00",
        durationMinutes: 120,
        endsNextDay: true,
      }),
    ).toEqual({
      mode: "fixed",
      startTime: "23:00",
      endTime: "01:00",
      durationMinutes: "120",
      endsNextDay: true,
    });
  });

  it("calculates fixed duration", () => {
    expect(
      validateTimingFormDraft({
        ...createTimingFormDraft(),
        startTime: "09:00",
        endTime: "11:30",
      }),
    ).toMatchObject({
      success: true,
      timing: {
        mode: "fixed",
        durationMinutes: 150,
      },
    });
  });

  it("calculates overnight duration", () => {
    expect(
      validateTimingFormDraft({
        ...createTimingFormDraft(),
        startTime: "23:30",
        endTime: "01:00",
        endsNextDay: true,
      }),
    ).toMatchObject({
      success: true,
      timing: {
        mode: "fixed",
        durationMinutes: 90,
        endsNextDay: true,
      },
    });
  });

  it("supports a full 24-hour overnight activity", () => {
    expect(
      validateTimingFormDraft({
        ...createTimingFormDraft(),
        startTime: "09:00",
        endTime: "09:00",
        endsNextDay: true,
      }),
    ).toMatchObject({
      success: true,
      timing: {
        durationMinutes: 1440,
      },
    });
  });

  it("rejects overnight timing without the overnight flag", () => {
    expect(
      validateTimingFormDraft({
        ...createTimingFormDraft(),
        startTime: "23:00",
        endTime: "01:00",
        endsNextDay: false,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    " ",
    "0",
    "-1",
    "1.5",
    "1441",
    "abc",
    "Infinity",
  ])("rejects invalid flexible duration %j", (durationMinutes) => {
    expect(
      validateTimingFormDraft({
        ...createTimingFormDraft(),
        mode: "flexible",
        durationMinutes,
      }).success,
    ).toBe(false);
  });

  it.each([
    "1",
    "30",
    "1440",
  ])("accepts flexible duration %s", (durationMinutes) => {
    expect(
      validateTimingFormDraft({
        ...createTimingFormDraft(),
        mode: "flexible",
        durationMinutes,
      }),
    ).toMatchObject({
      success: true,
      timing: {
        mode: "flexible",
        durationMinutes: Number(durationMinutes),
      },
    });
  });

  it("excludes inactive fixed fields from flexible timing", () => {
    const result = validateTimingFormDraft({
      ...createTimingFormDraft(),
      mode: "flexible",
      endsNextDay: true,
      durationMinutes: "45",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.timing.startTime).toBeUndefined();
      expect(result.timing.endTime).toBeUndefined();
      expect(result.timing.endsNextDay).not.toBe(true);
    }
  });

  it("excludes inactive fields from all-day timing", () => {
    const result = validateTimingFormDraft({
      ...createTimingFormDraft(),
      mode: "all-day",
      endsNextDay: true,
      durationMinutes: "120",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.timing.mode).toBe("all-day");
      expect(result.timing.startTime).toBeUndefined();
      expect(result.timing.endTime).toBeUndefined();
      expect(result.timing.durationMinutes).toBeUndefined();
      expect(result.timing.endsNextDay).not.toBe(true);
    }
  });
});
