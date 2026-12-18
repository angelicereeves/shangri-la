// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { MidnightAccentPicker } from "./MidnightAccentPicker";
import type { HexColor } from "@/lib/appearance/accentColor";

it("reports incomplete or empty edits, normalizes valid hex, and follows external resets", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const change = vi.fn();
  const invalid = vi.fn();
  const render = (value: HexColor | null) => act(async () => {
    root.render(<MidnightAccentPicker value={value} mode="dark" onChange={change} onInvalidInputChange={invalid} />);
  });
  const input = () => container.querySelector<HTMLInputElement>('input[type="text"]')!;
  const type = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });

  try {
    await render("#FFFFFF");
    await type("#12");
    expect(invalid).toHaveBeenLastCalledWith(true);
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(change).not.toHaveBeenCalled();
    await type("");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    await type("#12345678");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(change).not.toHaveBeenCalled();
    await type("#a1b2c3");
    expect(change).toHaveBeenLastCalledWith("#A1B2C3");
    expect(invalid).toHaveBeenLastCalledWith(false);
    await render("#A1B2C3");
    await type("#2");
    await render(null);
    expect(input().value).toBe("");
    expect(invalid).toHaveBeenLastCalledWith(false);

    // Returning to a previous color must not resurrect
    // an invalid draft associated with that color.
    await render("#A1B2C3");
    expect(input().value.toUpperCase()).toBe("#A1B2C3");
    expect(input().getAttribute("aria-invalid")).toBe("false");
    expect(invalid).toHaveBeenLastCalledWith(false);

    // Explicitly resetting an already-monochrome picker
    // must also clear an incomplete custom color.
    await render(null);
    await type("#12");
    expect(invalid).toHaveBeenLastCalledWith(true);

    const monochrome = [...container.querySelectorAll("button")]
      .find((button) =>
        button.textContent?.includes("Original monochrome")
      );

    expect(monochrome).toBeDefined();

    await act(async () => monochrome!.click());

    expect(input().value).toBe("");
    expect(input().getAttribute("aria-invalid")).toBe("false");
    expect(invalid).toHaveBeenLastCalledWith(false);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
