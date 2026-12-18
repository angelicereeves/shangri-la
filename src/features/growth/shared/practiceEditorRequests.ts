import type {
  GrowthPracticeSession,
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import {
  GROWTH_PRACTICE_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/practiceMutations";

import { generateId } from "@/lib/utils/id";

export interface PracticeEditorDraft {
  title: string;
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  skillIds: string[];
  learningItemId: string;
  notes: string;
  reflection: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: string;
}

export function toPracticeLocalDateTime(
  value: string | Date,
): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "";
  }

  const pad = (number: number) =>
    String(number).padStart(2, "0");

  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-` +
    `${pad(date.getDate())}T${pad(date.getHours())}:` +
    `${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export function createPracticeDraft(
  session?: GrowthPracticeSession,
  now = new Date(),
): PracticeEditorDraft {
  const end = now;
  const start = new Date(now.getTime() - 1800000);

  return {
    title: session?.title ?? "",
    organization: session?.organization
      ? { ...session.organization }
      : null,
    tagIds: [...(session?.tagIds ?? [])],
    skillIds: [...(session?.skillIds ?? [])],
    learningItemId: session?.learningItemId ?? "",
    notes: session?.notes ?? "",
    reflection: session?.reflection ?? "",
    startedAt: toPracticeLocalDateTime(
      session?.startedAt ?? start,
    ),
    endedAt: toPracticeLocalDateTime(
      session?.endedAt ?? end,
    ),
    durationMinutes: String(
      session ? session.durationMs / 60000 : 30,
    ),
  };
}

function canonicalTimestamp(value: string): string {
  const date = new Date(value);

  return Number.isFinite(date.getTime())
    ? date.toISOString()
    : "";
}

function durationMs(value: string): number {
  return value.trim()
    ? Math.round(Number(value) * 60000)
    : NaN;
}

function activityPayload(draft: PracticeEditorDraft) {
  return {
    title: draft.title.trim(),
    organization: draft.organization ?? undefined,
    tagIds: [...draft.tagIds],
    skillIds: [...draft.skillIds],
    learningItemId:
      draft.learningItemId || undefined,
    notes: draft.notes.trim() || undefined,
    reflection:
      draft.reflection.trim() || undefined,
  };
}

function sameIds(
  first: readonly string[],
  second: readonly string[],
): boolean {
  return (
    first.length === second.length &&
    [...first].sort().every(
      (id, index) => id === [...second].sort()[index],
    )
  );
}

function sameOrganization(
  first: GrowthOrganizationReference | null,
  second: GrowthOrganizationReference | null,
): boolean {
  return (
    first?.kind === second?.kind &&
    first?.id === second?.id
  );
}

export function isPracticeDraftDirty(
  initial: PracticeEditorDraft,
  draft: PracticeEditorDraft,
): boolean {
  return (
    initial.title !== draft.title ||
    initial.notes !== draft.notes ||
    initial.reflection !== draft.reflection ||
    initial.startedAt !== draft.startedAt ||
    initial.endedAt !== draft.endedAt ||
    initial.durationMinutes !== draft.durationMinutes ||
    initial.learningItemId !== draft.learningItemId ||
    !sameOrganization(
      initial.organization,
      draft.organization,
    ) ||
    !sameIds(initial.tagIds, draft.tagIds) ||
    !sameIds(initial.skillIds, draft.skillIds)
  );
}

export function buildPracticeRecordRequest(
  draft: PracticeEditorDraft,
  operationId = generateId(),
) {
  return GROWTH_PRACTICE_REQUEST_SCHEMAS[
    "practice.recordSession"
  ].safeParse({
    operationId,
    operationType: "practice.recordSession",
    payload: {
      ...activityPayload(draft),
      startedAt: canonicalTimestamp(draft.startedAt),
      endedAt: canonicalTimestamp(draft.endedAt),
      durationMs: durationMs(draft.durationMinutes),
    },
  });
}

export function buildPracticeStartTimerRequest(
  draft: PracticeEditorDraft,
  operationId = generateId(),
) {
  return GROWTH_PRACTICE_REQUEST_SCHEMAS[
    "practice.startTimer"
  ].safeParse({
    operationId,
    operationType: "practice.startTimer",
    payload: activityPayload(draft),
  });
}

export function getPracticeSessionChanges(
  original: GrowthPracticeSession,
  draft: PracticeEditorDraft,
) {
  const initial = createPracticeDraft(original);

  return {
    ...(draft.title.trim() !== initial.title
      ? { title: draft.title.trim() }
      : {}),

    ...(draft.notes.trim() !== initial.notes
      ? { notes: draft.notes.trim() || null }
      : {}),

    ...(draft.reflection.trim() !== initial.reflection
      ? { reflection: draft.reflection.trim() || null }
      : {}),

    ...(!sameOrganization(
      initial.organization,
      draft.organization,
    )
      ? { organization: draft.organization }
      : {}),

    ...(!sameIds(initial.tagIds, draft.tagIds)
      ? { tagIds: [...draft.tagIds] }
      : {}),

    ...(!sameIds(initial.skillIds, draft.skillIds)
      ? { skillIds: [...draft.skillIds] }
      : {}),

    ...(draft.learningItemId !== initial.learningItemId
      ? { learningItemId: draft.learningItemId || null }
      : {}),

    ...(draft.startedAt !== initial.startedAt
      ? { startedAt: canonicalTimestamp(draft.startedAt) }
      : {}),

    ...(draft.endedAt !== initial.endedAt
      ? { endedAt: canonicalTimestamp(draft.endedAt) }
      : {}),

    ...(durationMs(draft.durationMinutes) !==
      original.durationMs
      ? { durationMs: durationMs(draft.durationMinutes) }
      : {}),
  };
}

export function buildPracticeCorrectionRequest(
  original: GrowthPracticeSession,
  draft: PracticeEditorDraft,
  reason = "",
  operationId = generateId(),
) {
  return GROWTH_PRACTICE_REQUEST_SCHEMAS[
    "practice.correctSession"
  ].safeParse({
    operationId,
    operationType: "practice.correctSession",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getPracticeSessionChanges(original, draft),
      reason: reason.trim() || undefined,
    },
  });
}

export function buildPracticeLifecycleRequest(
  session: GrowthPracticeSession,
  action: "void" | "restore",
  reason = "",
  operationId = generateId(),
) {
  const payload = {
    entityId: session.id,
    expectedVersion: session.version,
    reason: reason.trim() || undefined,
  };

  if (action === "void") {
    return GROWTH_PRACTICE_REQUEST_SCHEMAS[
      "practice.voidSession"
    ].safeParse({
      operationId,
      operationType: "practice.voidSession",
      payload,
    });
  }

  return GROWTH_PRACTICE_REQUEST_SCHEMAS[
    "practice.restoreSession"
  ].safeParse({
    operationId,
    operationType: "practice.restoreSession",
    payload,
  });
}

export function buildPracticeTimerRequest(
  timer: GrowthPracticeTimer,
  action: "pause" | "resume" | "discard" | "finish",
  completion?: {
    notes: string;
    reflection: string;
  },
  operationId = generateId(),
) {
  const payload = {
    timerId: timer.timerId,
    expectedVersion: timer.version,
  };

  switch (action) {
    case "pause":
      return GROWTH_PRACTICE_REQUEST_SCHEMAS[
        "practice.pauseTimer"
      ].safeParse({
        operationId,
        operationType: "practice.pauseTimer",
        payload,
      });

    case "resume":
      return GROWTH_PRACTICE_REQUEST_SCHEMAS[
        "practice.resumeTimer"
      ].safeParse({
        operationId,
        operationType: "practice.resumeTimer",
        payload,
      });

    case "discard":
      return GROWTH_PRACTICE_REQUEST_SCHEMAS[
        "practice.discardTimer"
      ].safeParse({
        operationId,
        operationType: "practice.discardTimer",
        payload,
      });

    case "finish":
      return GROWTH_PRACTICE_REQUEST_SCHEMAS[
        "practice.finishTimer"
      ].safeParse({
        operationId,
        operationType: "practice.finishTimer",
        payload: {
          ...payload,
          ...(completion
            ? {
                notes: completion.notes.trim() || null,
                reflection:
                  completion.reflection.trim() || null,
              }
            : {}),
        },
      });
  }
}
