// @vitest-environment jsdom
import { act, StrictMode, useContext } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { User } from "firebase/auth";

import { ThemeContext, ThemeProvider } from "./ThemeProvider";
import { createDefaultPreferences } from "@/config/defaultPreferences";
import type { ThemeContextValue } from "@/types/theme";

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as User | null },
  session: { user: null as User | null, preferences: null as unknown, refreshPreferences: vi.fn() },
  patch: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mocks.session }));
vi.mock("@/lib/firebase/client", () => ({ auth: mocks.auth }));
vi.mock("@/services/preferencesService", () => ({ patchAppearancePreferences: mocks.patch }));

async function mount() {
  mocks.session.refreshPreferences.mockResolvedValue(undefined);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let value: ThemeContextValue | undefined;
  const root = createRoot(document.createElement("div"));
  function Probe() {
    value = useContext(ThemeContext);
    return null;
  }

  async function render(user: User, midnightAccent: "#0088FF" | null = null) {
    mocks.auth.currentUser = user;
    mocks.session.user = user;
    mocks.session.preferences = {
      ...createDefaultPreferences(),
      appearance: { theme: "midnight", mode: "light", reducedMotion: false, midnightAccent },
    };
    await act(async () => root.render(<StrictMode><ThemeProvider><Probe /></ThemeProvider></StrictMode>));
  }

  const user = { uid: "qa" } as User;
  await render(user);

  return {
    user, render, current: () => value!,
    async unmount() {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    },
  };
}

it("clears an accent-only preview and conflicting accent reset without removing an unrelated mode preview", async () => {
  const view = await mount();
  try {
    await act(async () => view.current().previewMidnightAccent("#0088FF"));
    expect(view.current().isPreviewing).toBe(true);
    await act(async () => view.current().saveMidnightAccent("#0088FF"));
    expect(mocks.patch).toHaveBeenLastCalledWith("qa", { midnightAccent: "#0088FF" });
    expect(view.current().isPreviewing).toBe(false);

    await act(async () => view.current().previewAppearance("midnight", "dark", "#FFFFFF"));
    await act(async () => view.current().resetMidnightAccent());
    expect(view.current().appearanceMode).toBe("dark");
    expect(view.current().activeMidnightAccent).toBeNull();
    expect(mocks.patch).toHaveBeenLastCalledWith("qa", { midnightAccent: null });
  } finally {
    await view.unmount();
  }
});

it("retains a failed draft, rejects a stale same-UID save, and restores root styles on unmount", async () => {
  const element = document.documentElement;
  const originalTheme = element.getAttribute("data-theme");
  const view = await mount();
  try {
    await act(async () => view.current().previewMidnightAccent("#0088FF"));
    expect(element.style.getPropertyValue("--primary")).toMatch(/^#[A-F0-9]{6}$/);
    mocks.patch.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await expect(view.current().saveMidnightAccent("#0088FF")).rejects.toThrow("offline");
    });
    expect(view.current().activeMidnightAccent).toBe("#0088FF");

    const save = view.current().saveAppearanceMode;
    const replacement = { uid: view.user.uid } as User;
    await view.render(replacement);
    expect(view.current().isPreviewing).toBe(false);
    expect(element.style.getPropertyValue("--primary")).toBe("");
    await expect(save("dark")).rejects.toThrow("User preferences are unavailable.");
  } finally {
    await view.unmount();
  }
  expect(element.getAttribute("data-theme")).toBe(originalTheme);
});
