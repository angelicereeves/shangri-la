// @vitest-environment jsdom

import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useJournalActions } from "./useJournalActions";
import { useJournalEntries } from "./useJournalEntries";
import { useJournalHistory } from "./useJournalHistory";
import { calculateJournalStatistics } from "@/features/journal/utils/statistics";
import type { UserId } from "@/types/common";
import type { JournalEntry } from "@/types/journal";
import * as service from "@/services/journalService";

vi.mock("@/services/journalService", () => ({
  getJournalEntries: vi.fn(),
  createJournalEntry: vi.fn(),
  updateJournalEntry: vi.fn(),
  saveJournalEntryDraft: vi.fn(),
  publishJournalEntry: vi.fn(),
  unpublishJournalEntry: vi.fn(),
  toggleJournalFavorite: vi.fn(),
  deleteJournalEntry: vi.fn(),
}));

const date = "2026-12-07";
const draft = {
  title: "Journal lifecycle test",
  content: "First draft",
  dateKey: date,
  timezone: "UTC",
  category: null,
  mood: null,
  tags: [],
  favorite: false,
  status: "draft",
  promptId: null,
  promptText: null,
} satisfies Parameters<typeof service.createJournalEntry>[1];

const entry: JournalEntry = {
  ...draft,
  id: "entry-1",
  userId: "account-a",
  version: 1,
  createdAt: "2026-12-07T00:00:00.000Z",
  updatedAt: "2026-12-07T00:00:00.000Z",
};

function page(...entries: JournalEntry[]): service.JournalEntriesPage {
  return { entries, cursor: null, hasMore: false };
}

function useJournalViews(userId: UserId | null) {
  const collection = useJournalEntries(userId);
  const actions = useJournalActions({
    userId,
    onEntrySaved: collection.upsertEntry,
    onEntryDeleted: collection.removeEntry,
  });
  return {
    collection,
    actions,
    history: useJournalHistory({ entries: collection.entries, today: date }),
    statistics: calculateJournalStatistics(collection.entries, date),
  };
}

let root: Root;
let journal: ReturnType<typeof useJournalViews>;

function Harness({ userId }: { userId: UserId | null }) {
  const views = useJournalViews(userId);
  useLayoutEffect(() => {
    journal = views;
  }, [views]);
  return null;
}

async function openJournal(userId: UserId | null) {
  await act(async () => root.render(<Harness userId={userId} />));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it("updates History, Calendar, and Statistics throughout the entry lifecycle", async () => {
  vi.mocked(service.getJournalEntries).mockResolvedValue(page());
  await openJournal(entry.userId);

  vi.mocked(service.createJournalEntry).mockResolvedValueOnce(entry);
  await act(async () => {
    await journal.actions.create(draft, entry.id);
  });
  expect(journal.history.visibleEntries).toEqual([entry]);
  expect(journal.history.calendarSummaries.get(date)).toMatchObject({
    draftEntries: 1,
    completedEntries: 0,
  });
  expect(journal.statistics).toMatchObject({ draftEntries: 1, totalWords: 0 });

  const revisedDraft = { ...draft, content: "Latest draft text" };
  const revised = { ...entry, ...revisedDraft, version: 2 };
  vi.mocked(service.saveJournalEntryDraft).mockResolvedValueOnce(revised);
  await act(async () => {
    await journal.actions.saveDraft(entry.id, revisedDraft, entry.version);
  });
  expect(journal.history.visibleEntries).toEqual([revised]);

  vi.mocked(service.getJournalEntries).mockResolvedValue(page(revised));
  await act(async () => journal.collection.refresh());
  expect(journal.history.visibleEntries).toEqual([revised]);

  const published = { ...revised, status: "published" as const, version: 3 };
  vi.mocked(service.publishJournalEntry).mockResolvedValueOnce(published);
  await act(async () => {
    await journal.actions.publish(entry.id, revised.version);
  });
  expect(journal.history.visibleEntries).toEqual([published]);
  expect(journal.history.calendarSummaries.get(date)).toMatchObject({
    draftEntries: 0,
    completedEntries: 1,
  });
  expect(journal.statistics).toMatchObject({ publishedEntries: 1, totalWords: 3 });

  const edited = { ...published, content: "Latest published journal entry text", version: 4 };
  vi.mocked(service.updateJournalEntry).mockResolvedValueOnce(edited);
  await act(async () => {
    await journal.actions.update(entry.id, { content: edited.content }, published.version);
  });
  expect(journal.history.visibleEntries).toEqual([edited]);
  expect(journal.statistics.totalWords).toBe(5);

  const favorite = { ...edited, favorite: true, version: 5 };
  vi.mocked(service.toggleJournalFavorite).mockResolvedValueOnce(favorite);
  await act(async () => {
    await journal.actions.toggleFavorite(entry.id, edited.version);
  });
  act(() => journal.history.changeView("favorites"));
  expect(journal.history.visibleEntries).toEqual([favorite]);
  expect(journal.history.favoriteCount).toBe(1);
  expect(journal.statistics.favoriteEntries).toBe(1);
  act(() => journal.history.changeView("calendar"));

  const unpublished = { ...favorite, status: "draft" as const, version: 6 };
  vi.mocked(service.unpublishJournalEntry).mockResolvedValueOnce(unpublished);
  await act(async () => {
    await journal.actions.unpublish(entry.id, favorite.version);
  });
  expect(journal.history.visibleEntries).toEqual([unpublished]);
  expect(journal.history.calendarSummaries.get(date)).toMatchObject({
    draftEntries: 1,
    completedEntries: 0,
  });
  expect(journal.statistics).toMatchObject({ draftEntries: 1, publishedEntries: 0, totalWords: 0 });

  vi.mocked(service.deleteJournalEntry).mockResolvedValueOnce(undefined);
  await act(async () => {
    await journal.actions.remove(entry.id, unpublished.version);
  });
  expect(service.deleteJournalEntry).toHaveBeenCalledWith(entry.userId, entry.id, unpublished.version);
  expect(journal.history.visibleEntries).toEqual([]);
  expect(journal.history.calendarSummaries.has(date)).toBe(false);
  expect(journal.statistics).toMatchObject({ totalEntries: 0, draftEntries: 0, favoriteEntries: 0 });
});

it("keeps an older saved response from replacing the newest entry in the reports", async () => {
  const latest = { ...entry, status: "published" as const, version: 3 };
  vi.mocked(service.getJournalEntries).mockResolvedValueOnce(page(latest));
  await openJournal(entry.userId);

  act(() => journal.collection.upsertEntry({ ...entry, version: 2 }));

  expect(journal.history.visibleEntries).toEqual([latest]);
  expect(journal.history.calendarSummaries.get(date)?.completedEntries).toBe(1);
  expect(journal.statistics).toMatchObject({ totalEntries: 1, publishedEntries: 1, totalWords: 2 });
});

it("ignores a late history response after switching accounts and clears reports on sign-out", async () => {
  const otherEntry = { ...entry, id: "entry-b", userId: "account-b", dateKey: "2026-12-06" as const };
  let finishOldLoad!: (result: service.JournalEntriesPage) => void;
  const oldLoad = new Promise<service.JournalEntriesPage>((resolve) => {
    finishOldLoad = resolve;
  });
  vi.mocked(service.getJournalEntries)
    .mockResolvedValueOnce(page(entry))
    .mockReturnValueOnce(oldLoad)
    .mockResolvedValueOnce(page(otherEntry));

  await openJournal(entry.userId);
  expect(journal.history.visibleEntries).toEqual([entry]);
  await act(async () => journal.collection.refresh());
  expect(journal.collection.loading).toBe(true);

  await openJournal(otherEntry.userId);
  await act(async () => finishOldLoad(page(entry)));

  expect(journal.history.visibleEntries).toEqual([otherEntry]);
  expect(journal.history.calendarSummaries.has(date)).toBe(false);
  expect(journal.history.calendarSummaries.get(otherEntry.dateKey)?.draftEntries).toBe(1);
  expect(journal.statistics).toMatchObject({ totalEntries: 1, draftEntries: 1 });

  await openJournal(null);
  expect(journal.history.visibleEntries).toEqual([]);
  expect(journal.history.calendarSummaries.size).toBe(0);
  expect(journal.statistics).toMatchObject({ totalEntries: 0, draftEntries: 0 });
});
