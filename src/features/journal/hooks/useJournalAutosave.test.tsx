// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useJournalAutosave } from "./useJournalAutosave";
import { useJournalEditor } from "./useJournalEditor";
import { useJournalNavigationGuard } from "./useJournalNavigationGuard";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { NavigationGuardProvider } from "@/providers/NavigationGuardProvider";
import { ConfirmationProvider } from "@/components/shared/ConfirmationProvider";
import { ToastProvider } from "@/components/shared/ToastProvider";
import type { JournalEntry } from "@/types/journal";

vi.mock("@/lib/firebase/client", () => ({ db: {} }));

function pendingSave() {
  let resolve!: (entry: JournalEntry) => void;
  const promise = new Promise<JournalEntry>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

const entry: JournalEntry = {
  id: "entry-1",
  userId: "user-1",
  dateKey: "2026-12-07",
  timezone: "UTC",
  title: "Autosave test",
  content: "Original text",
  category: null,
  mood: null,
  tags: [],
  favorite: false,
  status: "draft",
  promptId: null,
  promptText: null,
  version: 1,
  createdAt: "2026-12-07T00:00:00.000Z",
  updatedAt: "2026-12-07T00:00:00.000Z",
};

const autosaveDelay = 50;

function renderEditor(saveDraft: Parameters<typeof useJournalAutosave>[0]["saveDraft"]) {
  const create = vi.fn<() => Promise<JournalEntry>>();
  function useEditorAndNavigation() {
    const editor = useJournalEditor();
    const { requestNavigation } = useNavigationGuard();
    const [isBusy, setBusy] = useState(false);
    const autosave = useJournalAutosave({
      session: editor.session,
      isDirty: editor.isDirty,
      delay: autosaveDelay,
      create,
      saveDraft,
      acknowledgeSave: editor.acknowledgeSave,
      setSaveStatus: editor.setSaveStatus,
    });

    useJournalNavigationGuard({
      isOpen: editor.isOpen,
      isDirty: editor.isDirty,
      isSaving: autosave.isSaving,
      isBusy,
      flush: autosave.flush,
      cancelScheduledSave: autosave.cancelScheduledSave,
      setBusy,
    });

    return { editor, requestNavigation };
  }

  let view!: ReturnType<typeof useEditorAndNavigation>;
  function Harness() {
    view = useEditorAndNavigation();
    return null;
  }

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <ToastProvider>
        <ConfirmationProvider>
          <NavigationGuardProvider>
            <Harness />
          </NavigationGuardProvider>
        </ConfirmationProvider>
      </ToastProvider>
    );
  });

  return {
    get editor() {
      return view.editor;
    },
    get requestNavigation() {
      return view.requestNavigation;
    },
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

const originalDialogMethods = {
  showModal: Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype, "showModal"
  ),
  close: Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype, "close"
  ),
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();

  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    writable: true,
    value: function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });

  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    writable: true,
    value: function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
});

afterEach(() => {
  for (const [name, descriptor] of Object.entries(originalDialogMethods)) {
    if (descriptor) {
      Object.defineProperty(
        HTMLDialogElement.prototype, name, descriptor
      );
    } else {
      Reflect.deleteProperty(HTMLDialogElement.prototype, name);
    }
  }

  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("saves the newest draft with the updated version before allowing navigation", async () => {
  const firstSave = pendingSave();
  const secondSave = pendingSave();
  const saveDraft = vi.fn()
    .mockReturnValueOnce(firstSave.promise)
    .mockReturnValueOnce(secondSave.promise);
  const navigate = vi.fn();
  const view = renderEditor(saveDraft);

  try {
    act(() => view.editor.openExisting(entry));
    act(() => view.editor.updateField("content", "First edit"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(autosaveDelay);
    });

    expect(saveDraft).toHaveBeenCalledExactlyOnceWith(
      entry.id,
      expect.objectContaining({ content: "First edit" }),
      1
    );

    act(() => view.editor.updateField("content", "Newest edit"));
    let navigation!: Promise<boolean>;
    act(() => {
      navigation = view.requestNavigation(navigate);
    });
    expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();

    await act(async () => {
      firstSave.resolve({ ...entry, content: "First edit", version: 2 });
    });
    expect(saveDraft).toHaveBeenCalledTimes(2);
    expect(saveDraft).toHaveBeenNthCalledWith(
      2,
      entry.id,
      expect.objectContaining({ content: "Newest edit" }),
      2
    );
    expect(navigate).not.toHaveBeenCalled();

    await act(async () => {
      secondSave.resolve({ ...entry, content: "Newest edit", version: 3 });
      await expect(navigation).resolves.toBe(true);
    });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(saveDraft).toHaveBeenCalledTimes(2);
    expect(view.editor.session?.draft.content).toBe("Newest edit");
    expect(view.editor.session?.saveStatus).toBe("saved");
  } finally {
    view.unmount();
  }
});

it("keeps the unsaved draft when the save fails and the user cancels navigation", async () => {
  const saveDraft = vi.fn().mockRejectedValueOnce(new Error("Save failed"));
  const navigate = vi.fn();
  const view = renderEditor(saveDraft);

  try {
    act(() => view.editor.openExisting(entry));
    act(() => view.editor.updateField("content", "Keep this unsaved edit"));

    let navigation!: Promise<boolean>;

    await act(async () => {
      navigation = view.requestNavigation(navigate);
    });

    const dialog = document.querySelector("dialog[open]");

    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain("Discard unsaved writing?");
    expect(navigate).not.toHaveBeenCalled();

    const keepWriting = Array.from(
      dialog!.querySelectorAll("button")
    ).find((button) => button.textContent?.trim() === "Keep writing");

    expect(keepWriting).toBeDefined();

    await act(async () => {
      keepWriting!.click();
      await expect(navigation).resolves.toBe(false);
    });

    expect(document.querySelector("dialog[open]")).toBeNull();

    expect(saveDraft).toHaveBeenCalledExactlyOnceWith(
      entry.id,
      expect.objectContaining({ content: "Keep this unsaved edit" }),
      entry.version
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(view.editor.isOpen).toBe(true);
    expect(view.editor.isDirty).toBe(true);
    expect(view.editor.session?.draft.content).toBe("Keep this unsaved edit");
    expect(view.editor.session?.savedDraft.content).toBe(entry.content);
    expect(view.editor.session?.saveStatus).toBe("error");
  } finally {
    view.unmount();
  }
});

it("ignores a pending save after the same draft opens in a new editor session", async () => {
  const oldSave = pendingSave();
  const saveDraft = vi.fn().mockReturnValueOnce(oldSave.promise);
  const view = renderEditor(saveDraft);

  try {
    act(() => view.editor.openExisting(entry));
    const oldSessionId = view.editor.session?.sessionId;
    act(() => view.editor.updateField("content", "Old session edit"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(autosaveDelay);
    });

    expect(saveDraft).toHaveBeenCalledExactlyOnceWith(
      entry.id,
      expect.objectContaining({ content: "Old session edit" }),
      entry.version
    );
    expect(view.editor.session?.saveStatus).toBe("saving");

    const reopenedEntry = { ...entry, content: "New session text" };
    act(() => view.editor.openExisting(reopenedEntry));
    const newSession = view.editor.session;
    expect(newSession?.sessionId).toBeDefined();
    expect(newSession?.sessionId).not.toBe(oldSessionId);
    expect(newSession?.saveStatus).toBe("saved");

    await act(async () => {
      oldSave.resolve({
        ...entry,
        content: "Old session edit",
        version: entry.version + 1,
      });
    });

    expect(view.editor.session?.sessionId).toBe(newSession?.sessionId);
    expect(view.editor.session?.draft.content).toBe(reopenedEntry.content);
    expect(view.editor.session?.savedDraft.content).toBe(reopenedEntry.content);
    expect(view.editor.session?.version).toBe(reopenedEntry.version);
    expect(view.editor.session?.saveStatus).toBe("saved");
    expect(view.editor.isDirty).toBe(false);
    expect(saveDraft).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
  }
});
