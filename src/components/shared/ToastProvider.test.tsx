// @vitest-environment jsdom

import {
  describe,
  expect,
  it,
} from "vitest";

import {
  appendToast,
  resolveToastDuration,
  type ToastRecord,
} from "./ToastProvider";

function createToast(
  id: string,
  overrides: Partial<ToastRecord> = {},
): ToastRecord {
  return {
    id,
    title: `Notification ${id}`,
    tone: "success",
    durationMs: 4000,
    ...overrides,
  };
}

describe("Toast durations", () => {
  it.each([
    ["success", 4000],
    ["error", 8000],
    ["warning", 6000],
    ["info", 4000],
  ] as const)(
    "uses the default duration for %s",
    (tone, duration) => {
      expect(
        resolveToastDuration(tone),
      ).toBe(duration);
    },
  );

  it("supports custom durations", () => {
    expect(
      resolveToastDuration("success", 2000),
    ).toBe(2000);
  });

  it("supports persistent notifications", () => {
    expect(
      resolveToastDuration("info", 0),
    ).toBe(0);
  });

  it.each([
    -1,
    NaN,
    Infinity,
    -Infinity,
  ])(
    "falls back for invalid duration %s",
    (duration) => {
      expect(
        resolveToastDuration("success", duration),
      ).toBe(4000);
    },
  );

  it("caps excessively long durations", () => {
    expect(
      resolveToastDuration("info", 120000),
    ).toBe(60000);
  });
});

describe("Toast collection", () => {
  it("adds a notification", () => {
    const toast = createToast("1");

    expect(
      appendToast([], toast),
    ).toEqual([toast]);
  });

  it("preserves notification ordering", () => {
    const first = createToast("1");
    const second = createToast("2");

    expect(
      appendToast([first], second),
    ).toEqual([first, second]);
  });

  it("limits the visible notification count", () => {
    const current = [
      createToast("1"),
      createToast("2"),
      createToast("3"),
    ];

    expect(
      appendToast(current, createToast("4"))
        .map((toast) => toast.id),
    ).toEqual(["2", "3", "4"]);
  });

  it("replaces notifications with matching dedupe keys", () => {
    const first = createToast("1", {
      dedupeKey: "operation-1",
    });

    const second = createToast("2", {
      dedupeKey: "operation-1",
    });

    expect(
      appendToast([first], second),
    ).toEqual([second]);
  });

  it("preserves unrelated notifications", () => {
    const first = createToast("1", {
      dedupeKey: "operation-1",
    });

    const second = createToast("2", {
      dedupeKey: "operation-2",
    });

    expect(
      appendToast([first], second),
    ).toEqual([first, second]);
  });

  it("allows notifications without dedupe keys", () => {
    const first = createToast("1");
    const second = createToast("2");

    expect(
      appendToast([first], second),
    ).toEqual([first, second]);
  });

  it("replaces a duplicate notification identifier", () => {
    const first = createToast("1");

    const replacement = createToast("1", {
      title: "Updated notification",
    });

    expect(
      appendToast([first], replacement),
    ).toEqual([replacement]);
  });

  it("does not mutate the existing collection", () => {
    const first = createToast("1");

    const current = Object.freeze([first]);

    appendToast(current, createToast("2"));

    expect(current).toEqual([first]);
  });
});
