// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useJournalAutosave } from "./useJournalAutosave";
import { useJournalEditor } from "./useJournalEditor";
import { useJournalNavigationGuard } from "./useJournalNavigationGuard";
import { useNavigationGuard } from "@/hooks/useNavigationGuard";
import { NavigationGuardProvider } from "@/providers/NavigationGuardProvider";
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

  const root = createRoot(document.createElement("div"));
  act(() => {
    root.render(
      <NavigationGuardProvider>
        <Harness />
      </NavigationGuardProvider>
    );
  });

  return {
    get editor() {
      return view.editor;
    },
    get requestNavigation() {
      return view.requestNavigation;
    },
    unmount: () => act(() => root.unmount()),
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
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
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const navigate = vi.fn();
  const view = renderEditor(saveDraft);

  try {
    act(() => view.editor.openExisting(entry));
    act(() => view.editor.updateField("content", "Keep this unsaved edit"));

    await act(async () => {
      await expect(view.requestNavigation(navigate)).resolves.toBe(false);
    });

    expect(saveDraft).toHaveBeenCalledExactlyOnceWith(
      entry.id,
      expect.objectContaining({ content: "Keep this unsaved edit" }),
      entry.version
    );
    expect(confirm).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("discard your unsaved changes")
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
