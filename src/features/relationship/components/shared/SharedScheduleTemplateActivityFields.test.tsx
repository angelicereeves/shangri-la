// @vitest-environment jsdom

import { act, useState } from "react";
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
  SCHEDULE_LIMITS,
  SCHEDULE_PRIORITIES,
} from "@/config/schedule";

import {
  ACTIVITY_CATEGORY_OPTIONS,
  ACTIVITY_ICON_OPTIONS,
  ACTIVITY_COLOR_OPTIONS,
} from "@/features/schedule/utils/activityAppearance";

import {
  createTemplateActivityFormDraft,
  validateTemplateActivityAddForm,
  type ScheduleTemplateActivityFormDraft,
} from "../../client/collaboration/scheduleTemplateActivityForm";

import SharedScheduleTemplateActivityFields from "./SharedScheduleTemplateActivityFields";

describe("SharedScheduleTemplateActivityFields", () => {
  let container: HTMLDivElement;
  let root: Root;

  const onChange = vi.fn();
  const onInvalidColorChange = vi.fn();

  let currentDraft: ScheduleTemplateActivityFormDraft;
  let currentInvalidColor: boolean;

  beforeEach(() => {
    vi.clearAllMocks();

    currentDraft = createTemplateActivityFormDraft();
    currentInvalidColor = false;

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

  function Harness({
    initial,
    disabled,
  }: {
    initial: ScheduleTemplateActivityFormDraft;
    disabled: boolean;
  }) {
    const [draft, setDraft] = useState(initial);

    return (
      <SharedScheduleTemplateActivityFields
        draft={draft}
        disabled={disabled}
        onChange={(next) => {
          currentDraft = next;
          onChange(next);
          setDraft(next);
        }}
        onInvalidColorChange={(invalid) => {
          currentInvalidColor = invalid;
          onInvalidColorChange(invalid);
        }}
      />
    );
  }

  async function render({
    initial = createTemplateActivityFormDraft(),
    disabled = false,
  }: {
    initial?: ScheduleTemplateActivityFormDraft;
    disabled?: boolean;
  } = {}) {
    currentDraft = initial;

    await act(async () => {
      root.render(
        <Harness
          initial={initial}
          disabled={disabled}
        />,
      );
    });
  }

  function element<T extends HTMLElement>(
    selector: string,
  ): T {
    const result = container.querySelector<T>(selector);

    if (!result) {
      throw new Error(`Missing element: ${selector}`);
    }

    return result;
  }

  function input(suffix: string) {
    return element<HTMLInputElement>(
      `input[id$="-${suffix}"]`,
    );
  }

  function select(suffix: string) {
    return element<HTMLSelectElement>(
      `select[id$="-${suffix}"]`,
    );
  }

  async function change(
    target:
      | HTMLInputElement
      | HTMLTextAreaElement
      | HTMLSelectElement,
    value: string,
  ) {
    const prototype =
      target instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : target instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;

    const setter =
      Object.getOwnPropertyDescriptor(
        prototype,
        "value",
      )?.set;

    if (!setter) {
      throw new Error("Missing native value setter.");
    }

    await act(async () => {
      setter.call(target, value);

      target.dispatchEvent(
        new Event("input", { bubbles: true }),
      );

      target.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
    });
  }

  async function click(selector: string) {
    await act(async () => {
      element<HTMLElement>(selector).click();
    });
  }

  async function selectTiming(
    mode: "fixed" | "flexible" | "all-day",
  ) {
    await click(
      `input[type="radio"][name$="-mode"][value="${mode}"]`,
    );
  }

  function validate() {
    return validateTemplateActivityAddForm(
      1,
      currentDraft,
      currentInvalidColor,
    );
  }

  it("renders the default activity draft", async () => {
    await render();

    expect(input("title").value).toBe("");
    expect(select("category").value).toBe("routine");
    expect(select("priority").value).toBe("medium");

    expect(input("start").value).toBe("09:00");
    expect(input("end").value).toBe("10:00");

    expect(input("hex").value).toBe("#10b981");

    expect(
      element<HTMLInputElement>(
        'input[type="radio"][name$="-icon"][value="calendar"]',
      ).checked,
    ).toBe(true);
  });

  it("renders an existing populated draft", async () => {
    const initial = {
      ...createTemplateActivityFormDraft(),
      title: "Evening reading",
      description: "Read a chapter",
      category: "reading" as const,
      priority: "high" as const,
      color: "purple" as const,
      icon: "book" as const,
      optional: true,
    };

    await render({ initial });

    expect(input("title").value).toBe(initial.title);

    expect(
      element<HTMLTextAreaElement>(
        'textarea[id$="-description"]',
      ).value,
    ).toBe(initial.description);

    expect(select("category").value).toBe("reading");
    expect(select("priority").value).toBe("high");

    expect(input("hex").value).toBe("#a855f7");

    expect(
      element<HTMLInputElement>(
        'input[type="radio"][name$="-icon"][value="book"]',
      ).checked,
    ).toBe(true);

    expect(
      Array.from(
        container.querySelectorAll<HTMLInputElement>(
          'input[type="checkbox"]',
        ),
      ).find((item) =>
        item.closest("label")?.textContent?.includes(
          "Optional activity",
        ),
      )?.checked,
    ).toBe(true);
  });

  it("uses canonical title and description limits", async () => {
    await render();

    expect(input("title").required).toBe(true);

    expect(input("title").maxLength).toBe(
      SCHEDULE_LIMITS.activityTitle,
    );

    expect(
      element<HTMLTextAreaElement>(
        'textarea[id$="-description"]',
      ).maxLength,
    ).toBe(SCHEDULE_LIMITS.activityDescription);
  });

  it("associates title guidance with its input", async () => {
    await render();

    const title = input("title");

    const helpId =
      title.getAttribute("aria-describedby");

    expect(helpId).toBeTruthy();

    expect(
      document.getElementById(helpId!)?.textContent,
    ).toContain("Required");

    expect(
      title.getAttribute("aria-invalid"),
    ).toBe("true");

    await change(title, "Morning walk");

    expect(
      title.getAttribute("aria-invalid"),
    ).toBe("false");
  });

  it("updates the title and description", async () => {
    await render();

    await change(input("title"), "Morning walk");

    await change(
      element<HTMLTextAreaElement>(
        'textarea[id$="-description"]',
      ),
      "Walk along the beach",
    );

    expect(currentDraft.title).toBe("Morning walk");

    expect(currentDraft.description).toBe(
      "Walk along the beach",
    );

    expect(validate().success).toBe(true);
  });

  it("renders every configured category", async () => {
    await render();

    expect(
      Array.from(select("category").options).map(
        (option) => option.value,
      ),
    ).toEqual(
      ACTIVITY_CATEGORY_OPTIONS.map(
        (option) => option.id,
      ),
    );
  });

  it("renders every configured priority", async () => {
    await render();

    expect(
      Array.from(select("priority").options).map(
        (option) => option.value,
      ),
    ).toEqual(
      SCHEDULE_PRIORITIES.map(
        (option) => option.id,
      ),
    );
  });

  it("updates category and priority independently", async () => {
    await render();

    await change(select("category"), "physical");
    await change(select("priority"), "high");

    expect(currentDraft.category).toBe("physical");
    expect(currentDraft.priority).toBe("high");

    expect(currentDraft.color).toBe("emerald");
    expect(currentDraft.icon).toBe("calendar");
  });

  it("toggles optional activity in both directions", async () => {
    await render();

    const checkbox = Array.from(
      container.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      ),
    ).find((item) =>
      item.closest("label")?.textContent?.includes(
        "Optional activity",
      ),
    );

    expect(checkbox).toBeDefined();

    await act(async () => {
      checkbox!.click();
    });

    expect(currentDraft.optional).toBe(true);

    await act(async () => {
      checkbox!.click();
    });

    expect(currentDraft.optional).toBe(false);
  });

  it("updates fixed timing without changing other fields", async () => {
    await render();

    await change(input("title"), "Morning walk");
    await change(input("start"), "08:00");
    await change(input("end"), "08:45");

    expect(input("start").className).toContain("min-w-0");
    expect(input("start").className).toContain("max-w-full");
    expect(input("end").className).toContain("min-w-0");
    expect(input("end").className).toContain("max-w-full");

    expect(currentDraft.title).toBe("Morning walk");

    const result = validate();

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.payload.activity.timing).toMatchObject({
        mode: "fixed",
        startTime: "08:00",
        endTime: "08:45",
        durationMinutes: 45,
      });
    }
  });

  it("supports flexible timing", async () => {
    await render();

    await change(input("title"), "Reading");
    await selectTiming("flexible");

    expect(input("duration").required).toBe(true);

    await change(input("duration"), "45");

    const result = validate();

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.payload.activity.timing).toEqual({
        mode: "flexible",
        durationMinutes: 45,
      });
    }
  });

  it("rejects missing flexible duration", async () => {
    await render();

    await change(input("title"), "Reading");
    await selectTiming("flexible");
    await change(input("duration"), "");

    expect(validate().success).toBe(false);

    expect(container.textContent).toContain(
      "Enter an estimated duration.",
    );
  });

  it("supports all-day timing", async () => {
    await render();

    await change(input("title"), "Stay hydrated");
    await selectTiming("all-day");

    expect(
      container.querySelector('input[id$="-duration"]'),
    ).toBeNull();

    expect(
      container.querySelector('input[id$="-start"]'),
    ).toBeNull();

    const result = validate();

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.payload.activity.timing).toEqual({
        mode: "all-day",
      });
    }
  });

  it("preserves inactive timing values across mode changes", async () => {
    await render();

    await selectTiming("flexible");
    await change(input("duration"), "75");

    await selectTiming("all-day");
    await selectTiming("flexible");

    expect(input("duration").value).toBe("75");
  });

  it("renders every configured color preset", async () => {
    await render();

    for (const option of ACTIVITY_COLOR_OPTIONS) {
      expect(
        container.querySelector(
          `button[aria-label="Select color ${option.label}"]`,
        ),
      ).not.toBeNull();
    }
  });

  it("updates the selected preset color", async () => {
    await render();

    await click(
      'button[aria-label="Select color Purple"]',
    );

    expect(currentDraft.color).toBe("purple");
    expect(currentInvalidColor).toBe(false);

    expect(input("hex").value).toBe("#a855f7");
  });

  it("accepts and normalizes a custom color", async () => {
    await render();

    await change(input("title"), "Morning walk");
    await change(input("hex"), "#AABBCC");

    expect(currentDraft.color).toBe("#aabbcc");
    expect(currentInvalidColor).toBe(false);
    expect(validate().success).toBe(true);
  });

  it.each([
    "",
    "#",
    "#123",
    "#zzzzzz",
  ])(
    "reports invalid custom color %s without replacing the valid color",
    async (color) => {
      await render();

      await change(input("title"), "Morning walk");
      await change(input("hex"), color);

      expect(currentDraft.color).toBe("emerald");
      expect(currentInvalidColor).toBe(true);
      expect(validate().success).toBe(false);

      expect(
        input("hex").getAttribute("aria-invalid"),
      ).toBe("true");
    },
  );

  it("recovers from invalid color through a preset", async () => {
    await render();

    await change(input("title"), "Morning walk");
    await change(input("hex"), "#123");

    expect(currentInvalidColor).toBe(true);

    await click(
      'button[aria-label="Select color Emerald"]',
    );

    expect(currentDraft.color).toBe("emerald");
    expect(currentInvalidColor).toBe(false);
    expect(validate().success).toBe(true);
  });

  it("renders every configured icon", async () => {
    await render();

    expect(
      Array.from(
        container.querySelectorAll<HTMLInputElement>(
          'input[type="radio"][name$="-icon"]',
        ),
      ).map((item) => item.value),
    ).toEqual(
      ACTIVITY_ICON_OPTIONS.map((option) => option.id),
    );
  });

  it("updates icon selection and accessible feedback", async () => {
    await render();

    await click(
      'input[type="radio"][name$="-icon"][value="moon"]',
    );

    expect(currentDraft.icon).toBe("moon");

    expect(container.textContent).toContain(
      "Selected icon: Moon",
    );

    expect(
      element<HTMLInputElement>(
        'input[type="radio"][name$="-icon"][value="moon"]',
      ).checked,
    ).toBe(true);
  });

  it("does not expose private or protected activity fields", async () => {
    await render();

    const labels = Array.from(
      container.querySelectorAll("label, legend"),
    ).map((item) =>
      item.textContent?.trim().toLowerCase(),
    );

    for (const forbidden of [
      "notes",
      "private notes",
      "reminder",
      "linked resource",
      "sort order",
      "activity id",
      "owner id",
    ]) {
      expect(labels).not.toContain(forbidden);
    }

    expect(Object.keys(currentDraft).sort()).toEqual([
      "category",
      "color",
      "description",
      "icon",
      "optional",
      "priority",
      "timing",
      "title",
    ]);
  });

  it("disables every interactive control when unavailable", async () => {
    await render({ disabled: true });

    const controls = Array.from(
      container.querySelectorAll(
        "input, textarea, select, button",
      ),
    );

    expect(controls.length).toBeGreaterThan(0);

    for (const control of controls) {
      expect(control.matches(":disabled")).toBe(true);
    }
  });

  it("does not emit draft changes while disabled", async () => {
    await render({ disabled: true });

    onChange.mockClear();

    await change(input("title"), "Blocked change");

    await click(
      'button[aria-label="Select color Purple"]',
    );

    expect(onChange).not.toHaveBeenCalled();
  });

  it("preserves entered fields across temporary disabling", async () => {
    await render();

    await change(input("title"), "Morning walk");
    await change(select("category"), "physical");

    await render({ disabled: true });

    expect(input("title").value).toBe("Morning walk");
    expect(select("category").value).toBe("physical");

    await render({ disabled: false });

    expect(input("title").matches(":disabled")).toBe(false);

    expect(input("title").value).toBe("Morning walk");
    expect(select("category").value).toBe("physical");
  });

  it("does not mutate the supplied initial draft", async () => {
    const initial = createTemplateActivityFormDraft();

    const snapshot = JSON.stringify(initial);

    await render({ initial });

    await change(input("title"), "Morning walk");
    await change(select("category"), "physical");
    await selectTiming("flexible");
    await change(input("duration"), "45");

    expect(JSON.stringify(initial)).toBe(snapshot);
  });

  it("produces a valid combined activity payload", async () => {
    await render();

    await change(input("title"), "Evening reading");

    await change(
      element<HTMLTextAreaElement>(
        'textarea[id$="-description"]',
      ),
      "Read one chapter",
    );

    await change(select("category"), "reading");
    await change(select("priority"), "high");

    await selectTiming("flexible");
    await change(input("duration"), "30");

    await change(input("hex"), "#AABBCC");

    await click(
      'input[type="radio"][name$="-icon"][value="book"]',
    );

    const result = validate();

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.payload).toEqual({
        expectedVersion: 1,
        activity: {
          title: "Evening reading",
          description: "Read one chapter",
          category: "reading",
          priority: "high",
          optional: false,
          color: "#aabbcc",
          icon: "book",
          timing: {
            mode: "flexible",
            durationMinutes: 30,
          },
        },
      });
    }
  });
});
