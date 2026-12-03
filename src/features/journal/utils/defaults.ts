import {
  getDateKey,
  resolveTimezone,
} from "@/lib/utils/datetime";

import type {
  JournalEditorDraft,
  JournalFilters,
  JournalPrompt,
} from "@/types/journal";

/* =========================================================
   Create an empty journal draft
========================================================= */

export function createEmptyJournalDraft(
  timezone?: string,
  prompt?: JournalPrompt
): JournalEditorDraft {
  const resolvedTimezone =
    resolveTimezone(timezone);

  return {
    dateKey: getDateKey(
      new Date(),
      resolvedTimezone
    ),

    timezone: resolvedTimezone,

    title: "",
    content: "",

    category: prompt
      ? prompt.category
      : null,

    mood: null,

    tags: [],

    favorite: false,
    status: "draft",

    promptId: prompt?.id ?? null,
    promptText: prompt?.text ?? null,
  };
}

/* =========================================================
   Default journal filters
========================================================= */

export function createDefaultJournalFilters():
  JournalFilters {
  return {
    search: "",

    category: "all",
    mood: "all",
    status: "all",

    favoritesOnly: false,

    startDate: null,
    endDate: null,

    sortOrder: "newest",
  };
}