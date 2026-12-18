import type {
  GrowthPersonalEntity,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/personalMutations";

import type {
  GrowthDevelopmentAreaChanges,
} from "@/lib/validation/growth/personalMutations";

import { generateId } from "@/lib/utils/id";

import type {
  PersonalKind,
} from "./personalPresentation";

export interface PersonalDraft {
  title: string;
  description: string;
  motivation: string;
  notes: string;
  desiredOutcome: string;
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  favorite: boolean;
}

export function createPersonalDraft(
  entity?: GrowthPersonalEntity,
): PersonalDraft {
  return {
    title: entity?.title ?? "",
    description: entity?.description ?? "",
    motivation: entity?.motivation ?? "",
    notes: entity?.notes ?? "",
    desiredOutcome:
      (entity as GrowthDevelopmentArea | undefined)
        ?.desiredOutcome ?? "",
    organization: entity?.organization ?? null,
    tagIds: [...(entity?.tagIds ?? [])],
    favorite: entity?.favorite ?? false,
  };
}

function normalizedDraft(draft: PersonalDraft) {
  return {
    ...draft,
    title: draft.title.trim(),
    description: draft.description.trim(),
    motivation: draft.motivation.trim(),
    notes: draft.notes.trim(),
    desiredOutcome: draft.desiredOutcome.trim(),
    tagIds: [...draft.tagIds].sort(),
  };
}

function sameValue(first: unknown, second: unknown) {
  return JSON.stringify(first) === JSON.stringify(second);
}

export function isPersonalDraftDirty(
  initial: PersonalDraft,
  current: PersonalDraft,
): boolean {
  return !sameValue(
    normalizedDraft(initial),
    normalizedDraft(current),
  );
}

export function getPersonalChanges(
  kind: PersonalKind,
  original: GrowthPersonalEntity,
  draft: PersonalDraft,
): GrowthDevelopmentAreaChanges {
  const initial = normalizedDraft(
    createPersonalDraft(original),
  );

  const current = normalizedDraft(draft);

  const changes: GrowthDevelopmentAreaChanges = {};

  if (current.title !== initial.title) {
    changes.title = current.title;
  }

  for (const field of [
    "description",
    "motivation",
    "notes",
  ] as const) {
    if (current[field] !== initial[field]) {
      changes[field] = current[field] || null;
    }
  }

  if (
    kind === "development-area" &&
    current.desiredOutcome !== initial.desiredOutcome
  ) {
    changes.desiredOutcome =
      current.desiredOutcome || null;
  }

  if (!sameValue(current.organization, initial.organization)) {
    changes.organization = current.organization;
  }

  if (!sameValue(current.tagIds, initial.tagIds)) {
    changes.tagIds = current.tagIds;
  }

  if (current.favorite !== initial.favorite) {
    changes.favorite = current.favorite;
  }

  return changes;
}

export function buildCreatePersonalRequest(
  kind: PersonalKind,
  draft: PersonalDraft,
) {
  const current = normalizedDraft(draft);

  const payload = {
    title: current.title,
    description: current.description || undefined,
    motivation: current.motivation || undefined,
    notes: current.notes || undefined,
    organization: current.organization ?? undefined,
    tagIds: current.tagIds,
    favorite: current.favorite,
  };

  const operationId = generateId();

  if (kind === "interest") {
    return GROWTH_PERSONAL_REQUEST_SCHEMAS[
      "personal.createInterest"
    ].safeParse({
      operationType: "personal.createInterest",
      operationId,
      payload,
    });
  }

  return GROWTH_PERSONAL_REQUEST_SCHEMAS[
    "personal.createDevelopmentArea"
  ].safeParse({
    operationType: "personal.createDevelopmentArea",
    operationId,
    payload: {
      ...payload,
      desiredOutcome:
        current.desiredOutcome || undefined,
    },
  });
}

export function buildUpdatePersonalRequest(
  kind: PersonalKind,
  original: GrowthPersonalEntity,
  draft: PersonalDraft,
) {
  const changes = getPersonalChanges(
    kind,
    original,
    draft,
  );

  const payload = {
    entityId: original.id,
    expectedVersion: original.version,
    changes,
  };

  const operationId = generateId();

  if (kind === "interest") {
    return GROWTH_PERSONAL_REQUEST_SCHEMAS[
      "personal.updateInterest"
    ].safeParse({
      operationType: "personal.updateInterest",
      operationId,
      payload,
    });
  }

  return GROWTH_PERSONAL_REQUEST_SCHEMAS[
    "personal.updateDevelopmentArea"
  ].safeParse({
    operationType: "personal.updateDevelopmentArea",
    operationId,
    payload,
  });
}

export function buildPersonalLifecycleRequest(
  kind: PersonalKind,
  entity: GrowthPersonalEntity,
) {
  const payload = {
    entityId: entity.id,
    expectedVersion: entity.version,
  };

  const operationId = generateId();
  const restore = entity.archivedAt !== undefined;

  if (kind === "interest") {
    if (restore) {
      return GROWTH_PERSONAL_REQUEST_SCHEMAS[
        "personal.restoreInterest"
      ].safeParse({
        operationType: "personal.restoreInterest",
        operationId,
        payload,
      });
    }

    return GROWTH_PERSONAL_REQUEST_SCHEMAS[
      "personal.archiveInterest"
    ].safeParse({
      operationType: "personal.archiveInterest",
      operationId,
      payload,
    });
  }

  if (restore) {
    return GROWTH_PERSONAL_REQUEST_SCHEMAS[
      "personal.restoreDevelopmentArea"
    ].safeParse({
      operationType: "personal.restoreDevelopmentArea",
      operationId,
      payload,
    });
  }

  return GROWTH_PERSONAL_REQUEST_SCHEMAS[
    "personal.archiveDevelopmentArea"
  ].safeParse({
    operationType: "personal.archiveDevelopmentArea",
    operationId,
    payload,
  });
}
