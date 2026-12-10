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

async function mount(media?: EventTarget & { matches: boolean }) {
  if (media) vi.stubGlobal("matchMedia", () => media);
  mocks.session.refreshPreferences.mockResolvedValue(undefined);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let value: ThemeContextValue | undefined;
  const root = createRoot(document.createElement("div"));
  function Probe() {
    value = useContext(ThemeContext);
    return null;
  }

  async function render(
    user: User | null,
    midnightAccent: "#0088FF" | null = null,
    mode: "light" | "dark" | "system" = "light"
  ) {
    mocks.auth.currentUser = user;
    mocks.session.user = user;
    mocks.session.preferences = {
      ...createDefaultPreferences(),
      appearance: { theme: "midnight", mode, reducedMotion: false, midnightAccent },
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

it("recomputes a System preview in both directions and respects explicit modes", async () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  const view = await mount(media);
  try {
    await view.render(view.user, null, "system");
    await act(async () => view.current().previewAppearance("midnight", "system", "#000000"));
    const root = document.documentElement;
    const light = root.style.getPropertyValue("--primary");
    expect(root.dataset.mode).toBe("light");

    await act(async () => {
      media.matches = true;
      media.dispatchEvent(new Event("change"));
    });
    expect(root.dataset.mode).toBe("dark");
    expect(root.style.getPropertyValue("--primary")).not.toBe(light);
    expect(view.current().midnightAccent).toBe("#000000");

    await act(async () => {
      media.matches = false;
      media.dispatchEvent(new Event("change"));
    });
    expect(root.dataset.mode).toBe("light");
    expect(root.style.getPropertyValue("--primary")).toBe(light);

    await act(async () => view.current().previewAppearance("midnight", "dark", "#000000"));
    expect(root.dataset.mode).toBe("dark");
    await act(async () => {
      media.dispatchEvent(new Event("change"));
      view.current().previewAppearance("midnight", "light", "#000000");
      media.matches = true;
      media.dispatchEvent(new Event("change"));
    });
    expect(root.dataset.mode).toBe("light");
  } finally {
    await view.unmount();
  }
});

it("discards a pending preview on sign-out and keeps a second account isolated", async () => {
  const view = await mount();
  try {
    const priorSave = view.current().saveMidnightAccent;
    let finish!: () => void;
    mocks.patch.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    await act(async () => view.current().previewMidnightAccent("#FFFFFF"));
    let pending!: Promise<void>;
    await act(async () => { pending = view.current().saveMidnightAccent("#FFFFFF"); });
    await view.render(null);
    expect(document.documentElement.style.getPropertyValue("--primary")).toBe("");
    const second = { uid: "qa-other" } as User;
    await view.render(second, "#0088FF");
    await act(async () => { finish(); await pending; });
    expect(view.current().midnightAccent).toBe("#0088FF");
    expect(view.current().isPreviewing).toBe(false);
    expect(view.current().saving).toBe(false);
    await view.render(view.user);
    expect(view.current().midnightAccent).toBeNull();
    await expect(priorSave("#FFFFFF")).rejects.toThrow("User preferences are unavailable.");
  } finally {
    await view.unmount();
  }
});
