 // @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import AppearanceSettingsPage from "./page";
import { ToastProvider } from "@/components/shared/ToastProvider";
import { ConfirmationProvider } from "@/components/shared/ConfirmationProvider";
import { NavigationGuardProvider } from "@/providers/NavigationGuardProvider";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/settings/appearance",
}));
import { getTheme } from "@/config/themes";

vi.mock("@/hooks/useTheme", () => ({
  useTheme: () => ({
    activeTheme: getTheme("midnight"),
    activeThemeId: "midnight",
    savedThemeId: "midnight",
    midnightAccent: "#000000",
    savedMidnightAccent: "#000000",
    appearanceMode: "light",
    resolvedAppearanceMode: "light",
    cancelPreview: vi.fn(),
  }),
}));

it("announces an invalid accent instead of reporting that it was saved", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <ToastProvider>
          <ConfirmationProvider>
            <NavigationGuardProvider>
              <AppearanceSettingsPage />
            </NavigationGuardProvider>
          </ConfirmationProvider>
        </ToastProvider>
      );
    });
    expect(container.textContent).toContain("Your appearance preferences are saved.");
    const input = container.querySelector<HTMLInputElement>('input[type="text"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "#FFFFFFFF");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("Correct or cancel the accent draft before saving.");
    expect(container.textContent).not.toContain("Your appearance preferences are saved.");
    const save = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("Save appearance"));
    expect(save?.disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
