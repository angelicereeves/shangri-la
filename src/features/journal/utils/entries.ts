import {
  JOURNAL_LIMITS,
  JOURNAL_CATEGORY_OPTIONS,
  JOURNAL_MOOD_OPTIONS,
} from "@/config/journal";

import type {
  JournalEntry,
  JournalEditorDraft,
  JournalCategory,
  JournalMood,
} from "@/types/journal";

/* =========================================================
   Entry to editor draft
========================================================= */

export function journalEntryToDraft(
  entry: JournalEntry
): JournalEditorDraft {
  return {
    dateKey: entry.dateKey,
    timezone: entry.timezone,

    title: entry.title,
    content: entry.content,

    category: entry.category,
    mood: entry.mood,

    tags: [...entry.tags],

    favorite: entry.favorite,
    status: entry.status,

    promptId: entry.promptId,
    promptText: entry.promptText,
  };
}

/* =========================================================
   Entry display title
========================================================= */

export function getJournalEntryTitle(
  entry: Pick<JournalEntry, "title">
): string {
  return (
    entry.title.trim() ||
    "Untitled Entry"
  );
}

/* =========================================================
   Content preview
========================================================= */

export function getJournalEntryPreview(
  content: string,
  maximumLength = 180
): string {
  const normalized = content
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return "No writing yet.";
  }

  if (
    normalized.length <= maximumLength
  ) {
    return normalized;
  }

  const truncated = normalized.slice(
    0,
    maximumLength
  );

  const lastSpace =
    truncated.lastIndexOf(" ");

  return `${
    lastSpace > maximumLength * 0.7
      ? truncated.slice(0, lastSpace)
      : truncated
  }…`;
}

/* =========================================================
   Category and mood labels
========================================================= */

export function getJournalCategoryLabel(
  category: JournalCategory | null
): string {
  return (
    JOURNAL_CATEGORY_OPTIONS.find(
      (option) =>
        option.value === category
    )?.label ?? "Uncategorized"
  );
}

export function getJournalMoodLabel(
  mood: JournalMood | null
): string {
  return (
    JOURNAL_MOOD_OPTIONS.find(
      (option) =>
        option.value === mood
    )?.label ?? "No mood selected"
  );
}

export function getJournalMoodEmoji(
  mood: JournalMood | null
): string | null {
  return (
    JOURNAL_MOOD_OPTIONS.find(
      (option) =>
        option.value === mood
    )?.emoji ?? null
  );
}

/* =========================================================
   Normalize journal tags
========================================================= */

export function normalizeJournalTag(
  value: string
): string {
  return value
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function addJournalTag(
  tags: string[],
  value: string
): string[] {
  const tag = normalizeJournalTag(value);

  if (!tag) {
    return tags;
  }

  if (
    tag.length >
    JOURNAL_LIMITS.TAG_LENGTH
  ) {
    throw new Error(
      `Tags cannot exceed ${JOURNAL_LIMITS.TAG_LENGTH} characters.`
    );
  }

  const exists = tags.some(
    (existingTag) =>
      existingTag.toLowerCase() ===
      tag.toLowerCase()
  );

  if (exists) {
    return tags;
  }

  if (
    tags.length >=
    JOURNAL_LIMITS.MAX_TAGS
  ) {
    throw new Error(
      `You can add up to ${JOURNAL_LIMITS.MAX_TAGS} tags per entry.`
    );
  }

  return [...tags, tag];
}

export function removeJournalTag(
  tags: string[],
  value: string
): string[] {
  return tags.filter(
    (tag) =>
      tag.toLowerCase() !==
      value.toLowerCase()
  );
}

/* =========================================================
   Meaningful draft detection
========================================================= */

export function hasJournalDraftContent(
  draft: JournalEditorDraft
): boolean {
  return (
    draft.title.trim().length > 0 ||
    draft.content.trim().length > 0 ||
    draft.category !== null ||
    draft.mood !== null ||
    draft.tags.length > 0 ||
    draft.favorite ||
    draft.promptId !== null
  );
}

/* =========================================================
   Stable draft fingerprint
========================================================= */

export function getJournalDraftFingerprint(
  draft: JournalEditorDraft
): string {
  return JSON.stringify([
    draft.dateKey,
    draft.timezone,
    draft.title,
    draft.content,
    draft.category,
    draft.mood,
    draft.tags,
    draft.favorite,
    draft.status,
    draft.promptId,
    draft.promptText,
  ]);
}

/* =========================================================
   Compare editor drafts
========================================================= */

export function areJournalDraftsEqual(
  first: JournalEditorDraft,
  second: JournalEditorDraft
): boolean {
  return (
    getJournalDraftFingerprint(first) ===
    getJournalDraftFingerprint(second)
  );
}