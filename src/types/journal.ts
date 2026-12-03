import type {
  DateKey,
  EntityId,
  ISODateTime,
  UserId,
} from "./common";

import type {
  JOURNAL_CATEGORIES,
  JOURNAL_MOODS,
  JOURNAL_STATUSES,
} from "@/config/journal";

/* =========================================================
   Journal classifications
========================================================= */

export type JournalCategory =
  (typeof JOURNAL_CATEGORIES)[number];

export type JournalMood =
  (typeof JOURNAL_MOODS)[number];

export type JournalStatus =
  (typeof JOURNAL_STATUSES)[number];

/* =========================================================
   Journal entry
========================================================= */

export interface JournalEntry {
  id: EntityId;
  userId: UserId;

  dateKey: DateKey;
  timezone: string;

  title: string;
  content: string;

  category: JournalCategory | null;
  mood: JournalMood | null;

  tags: string[];

  favorite: boolean;
  status: JournalStatus;

  promptId: string | null;
  promptText: string | null;

  version: number;

  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/* =========================================================
   Entry creation and editing
========================================================= */

export type CreateJournalEntryInput = Omit<
  JournalEntry,
  | "id"
  | "userId"
  | "version"
  | "createdAt"
  | "updatedAt"
>;

export type UpdateJournalEntryInput =
  Partial<CreateJournalEntryInput>;

export type JournalEditorDraft =
  CreateJournalEntryInput;

/* =========================================================
   Journal prompts
========================================================= */

export interface JournalPrompt {
  id: EntityId;
  category: JournalCategory;
  text: string;
}

/* =========================================================
   Journal filtering
========================================================= */

export type JournalStatusFilter =
  | "all"
  | JournalStatus;

export type JournalSortOrder =
  | "newest"
  | "oldest"
  | "recently-edited";

export interface JournalFilters {
  search: string;

  category: JournalCategory | "all";
  mood: JournalMood | "all";
  status: JournalStatusFilter;

  favoritesOnly: boolean;

  startDate: DateKey | null;
  endDate: DateKey | null;

  sortOrder: JournalSortOrder;
}

/* =========================================================
   Journal statistics
========================================================= */

export interface JournalStatistics {
  totalEntries: number;
  publishedEntries: number;
  draftEntries: number;
  favoriteEntries: number;

  totalWords: number;
  averageWords: number;

  currentStreak: number;
  longestStreak: number;

  lastEntryDate: DateKey | null;
}

/* =========================================================
   Autosave state
========================================================= */

export type JournalSaveStatus =
  | "idle"
  | "unsaved"
  | "saving"
  | "saved"
  | "error"
  | "conflict";