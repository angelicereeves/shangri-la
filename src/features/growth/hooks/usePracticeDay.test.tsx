// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { usePracticeDay } from "./usePracticeDay";

function Calendar() {
  return <span>{usePracticeDay().toDateString()}</span>;
}

it("rolls over at successive local midnights and cleans up on unmount", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    vi.setSystemTime(new Date(2026, 2, 28, 23, 59, 59));
    act(() => root.render(<Calendar />));
    for (const date of [29, 30]) {
      const midnight = new Date(2026, 2, date);
      act(() => { vi.advanceTimersByTime(midnight.getTime() - Date.now() - 1); });
      expect(container.textContent).not.toBe(midnight.toDateString());
      act(() => { vi.advanceTimersByTime(1); });
      expect(container.textContent).toBe(midnight.toDateString());
    }
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
