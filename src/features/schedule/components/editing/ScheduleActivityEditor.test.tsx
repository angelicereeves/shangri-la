// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  scheduleActivityTimingSchema,
} from "@/lib/validation/schedule";

import ScheduleActivityEditor from "./ScheduleActivityEditor";

vi.mock("@/components/shared/ColorPicker", () => ({
  default: () => null,
}));

describe("ScheduleActivityEditor timing", () => {
  let container: HTMLDivElement;
  let root: Root;

  const onSubmit = vi.fn();
  const onCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    onSubmit.mockResolvedValue(undefined);

    container = document.createElement("div");
    document.body.appendChild(container);

    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });

    container.remove();
  });

  async function render(
    context: "daily" | "template" = "template",
    submitting = false,
  ) {
    await act(async () => {
      root.render(
        <ScheduleActivityEditor
          context={context}
          submitting={submitting}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />,
      );
    });
  }

  function input(suffix: string): HTMLInputElement {
    const element =
      container.querySelector<HTMLInputElement>(
        `input[id$="-${suffix}"]`,
      );

    if (!element) {
      throw new Error(`Missing input: ${suffix}`);
    }

    return element;
  }

  async function change(
    element: HTMLInputElement,
    value: string,
  ) {
    const setter =
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;

    if (!setter) {
      throw new Error("Missing native input setter.");
    }

    await act(async () => {
      setter.call(element, value);

      element.dispatchEvent(
        new Event("input", { bubbles: true }),
      );

      element.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
    });
  }

  async function selectTiming(
    mode: "fixed" | "flexible" | "all-day",
  ) {
    const radio =
      container.querySelector<HTMLInputElement>(
        `input[type="radio"][name$="-timing-mode"][value="${mode}"]`,
      );

    if (!radio) {
      throw new Error(`Missing timing mode: ${mode}`);
    }

    await act(async () => {
      radio.click();
    });
  }

  async function submit() {
    const button =
      container.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      );

    if (!button) {
      throw new Error("Missing submit button.");
    }

    await act(async () => {
      button.click();
    });
  }

  async function prepareFlexibleActivity(
    context: "daily" | "template" = "template",
  ) {
    await render(context);
    await change(input("title"), "Morning walk");
    await selectTiming("flexible");
  }

  it("defaults flexible timing to 30 minutes", async () => {
    await prepareFlexibleActivity();

    expect(input("duration").value).toBe("30");
    expect(input("duration").required).toBe(true);
  });

  it("provides accessible duration guidance", async () => {
    await prepareFlexibleActivity();

    const duration = input("duration");

    const helpId =
      duration.getAttribute("aria-describedby");

    expect(helpId).toBeTruthy();

    expect(
      document.getElementById(helpId!)?.textContent,
    ).toContain("estimated duration");

    expect(
      duration.getAttribute("aria-invalid"),
    ).toBe("false");
  });

  it.each([
    "daily",
    "template",
  ] as const)(
    "submits canonical flexible timing in %s context",
    async (context) => {
      await prepareFlexibleActivity(context);

      await submit();

      expect(onSubmit).toHaveBeenCalledTimes(1);

      const submitted = onSubmit.mock.calls[0][0];

      expect(submitted.timing).toEqual({
        mode: "flexible",
        durationMinutes: 30,
      });

      expect(
        scheduleActivityTimingSchema.safeParse(
          submitted.timing,
        ).success,
      ).toBe(true);
    },
  );

  it.each([
    "daily",
    "template",
  ] as const)(
    "rejects a missing duration in %s context",
    async (context) => {
      await prepareFlexibleActivity(context);

      await change(input("duration"), "");
      await submit();

      expect(onSubmit).not.toHaveBeenCalled();

      expect(container.textContent).toContain(
        "Enter an estimated duration.",
      );

      expect(
        input("duration").getAttribute("aria-invalid"),
      ).toBe("true");
    },
  );

  it("associates validation errors with the duration input", async () => {
    await prepareFlexibleActivity();

    await change(input("duration"), "");
    await submit();

    const describedBy =
      input("duration")
        .getAttribute("aria-describedby")
        ?.split(" ") ?? [];

    expect(describedBy).toHaveLength(2);

    expect(
      document.getElementById(describedBy[1])
        ?.textContent,
    ).toContain("Enter an estimated duration.");
  });

  it.each([
    "0",
    "-1",
    "1.5",
    "1441",
  ])(
    "rejects invalid duration %s",
    async (duration) => {
      await prepareFlexibleActivity();

      await change(input("duration"), duration);
      await submit();

      expect(onSubmit).not.toHaveBeenCalled();

      expect(container.textContent).toContain(
        "Enter a duration between 1 and 1440 minutes.",
      );
    },
  );

  it.each([
    1,
    30,
    45,
    1440,
  ])(
    "accepts valid duration %s",
    async (duration) => {
      await prepareFlexibleActivity();

      await change(
        input("duration"),
        String(duration),
      );

      await submit();

      expect(onSubmit).toHaveBeenCalledTimes(1);

      const submitted = onSubmit.mock.calls[0][0];

      expect(submitted.timing).toEqual({
        mode: "flexible",
        durationMinutes: duration,
      });

      expect(
        scheduleActivityTimingSchema.safeParse(
          submitted.timing,
        ).success,
      ).toBe(true);
    },
  );

  it("allows correction after a missing-duration error", async () => {
    await prepareFlexibleActivity();

    await change(input("duration"), "");
    await submit();

    expect(onSubmit).not.toHaveBeenCalled();

    await change(input("duration"), "45");

    expect(
      input("duration").getAttribute("aria-invalid"),
    ).toBe("false");

    await submit();

    expect(onSubmit).toHaveBeenCalledTimes(1);

    expect(
      onSubmit.mock.calls[0][0].timing.durationMinutes,
    ).toBe(45);
  });

  it("preserves the flexible duration across mode changes", async () => {
    await prepareFlexibleActivity();

    await change(input("duration"), "75");

    await selectTiming("all-day");
    await selectTiming("flexible");

    expect(input("duration").value).toBe("75");
  });

  it("does not include inactive duration in all-day timing", async () => {
    await prepareFlexibleActivity();

    await change(input("duration"), "");
    await selectTiming("all-day");

    await submit();

    expect(onSubmit).toHaveBeenCalledTimes(1);

    expect(onSubmit.mock.calls[0][0].timing).toEqual({
      mode: "all-day",
    });
  });

  it("calculates fixed duration independently of flexible input", async () => {
    await prepareFlexibleActivity();

    await change(input("duration"), "");
    await selectTiming("fixed");

    expect(input("start").className).toContain("min-w-0");
    expect(input("start").className).toContain("max-w-full");
    expect(input("end").className).toContain("min-w-0");
    expect(input("end").className).toContain("max-w-full");

    await submit();

    expect(onSubmit).toHaveBeenCalledTimes(1);

    const submitted = onSubmit.mock.calls[0][0];

    expect(submitted.timing).toEqual({
      mode: "fixed",
      startTime: "09:00",
      endTime: "10:00",
      durationMinutes: 60,
      endsNextDay: false,
    });

    expect(
      scheduleActivityTimingSchema.safeParse(
        submitted.timing,
      ).success,
    ).toBe(true);
  });

  it("blocks submission and duration editing while submitting", async () => {
    await prepareFlexibleActivity();

    await render("template", true);

    expect(input("duration").disabled).toBe(true);

    expect(
      container.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      )?.disabled,
    ).toBe(true);

    await submit();

    expect(onSubmit).not.toHaveBeenCalled();
  });
});
