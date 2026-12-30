import type {
  SharedGrowthLearningUnit,
  SharedGrowthPathStep,
} from "@/lib/validation/relationship/projections/growth";

import {
  createUnitPayload,
  updateUnitPayload,
  progressUnitPayload,
} from "../../shared/collaboration/growthLearningCollaboration";

import {
  createStepPayload,
  updateStepPayload,
  reorderStepPayload,
  progressStepPayload,
} from "../../shared/collaboration/growthPathCollaboration";

export type GrowthChild =
  | SharedGrowthLearningUnit
  | SharedGrowthPathStep;

export type GrowthChildResourceType =
  | "learning-item"
  | "path";

export type GrowthChildStatus =
  | "not-started"
  | "in-progress"
  | "completed";

export interface GrowthChildForm {
  title: string;
  description: string;
  order: string;
  estimatedDurationMinutes: string;
}

export interface GrowthChildParent {
  id: string;
  version: number;
}

export function createInitialGrowthChildForm(
  child: GrowthChild | null,
  nextOrder = 0,
): GrowthChildForm {
  return {
    title: child?.title ?? "",
    description: child?.description ?? "",
    order: String(child?.order ?? nextOrder),
    estimatedDurationMinutes:
      child &&
      "estimatedDurationMs" in child &&
      child.estimatedDurationMs !== null
        ? String(child.estimatedDurationMs / 60000)
        : "",
  };
}

export function isGrowthChildFormDirty(
  form: GrowthChildForm,
  initial: GrowthChildForm,
): boolean {
  return (
    form.title !== initial.title ||
    form.description !== initial.description ||
    form.order !== initial.order ||
    form.estimatedDurationMinutes !==
      initial.estimatedDurationMinutes
  );
}

function parseOrder(value: string): number {
  if (!/^\d+$/.test(value.trim())) {
    throw new Error("Enter a valid non-negative order.");
  }

  const order = Number(value);

  if (!Number.isSafeInteger(order)) {
    throw new Error("Enter a valid order.");
  }

  return order;
}

function parseDuration(
  value: string,
): number | undefined {
  if (!value.trim()) return undefined;

  const duration = Number(value) * 60000;

  if (
    !Number.isSafeInteger(duration) ||
    duration <= 0
  ) {
    throw new Error("Enter a valid positive duration.");
  }

  return duration;
}

export function buildGrowthChildCreateDraft(
  resourceType: GrowthChildResourceType,
  parent: GrowthChildParent,
  form: GrowthChildForm,
) {
  const title = form.title.trim();
  const description = form.description.trim();

  const presentation = {
    title,
    ...(description ? { description } : {}),
  };

  if (resourceType === "learning-item") {
    const duration = parseDuration(
      form.estimatedDurationMinutes,
    );

    return {
      operation: "children.create",
      payload: createUnitPayload.parse({
        learningItemId: parent.id,
        ...presentation,
        order: parseOrder(form.order),
        ...(duration === undefined
          ? {}
          : { estimatedDurationMs: duration }),
      }),
    };
  }

  return {
    operation: "children.create",
    payload: createStepPayload.parse({
      pathId: parent.id,
      expectedPathVersion: parent.version,
      ...presentation,
    }),
  };
}

export function buildGrowthChildUpdateDraft(
  resourceType: GrowthChildResourceType,
  parent: GrowthChildParent,
  child: GrowthChild,
  form: GrowthChildForm,
) {
  const title = form.title.trim();
  const description =
    form.description.trim() || null;

  const changes: {
    title?: string;
    description?: string | null;
    order?: number;
  } = {};

  if (title !== child.title.trim()) {
    changes.title = title;
  }

  if (
    description !==
    (child.description?.trim() || null)
  ) {
    changes.description = description;
  }

  if (resourceType === "learning-item") {
    const order = parseOrder(form.order);

    if (order !== child.order) {
      changes.order = order;
    }

    return {
      operation: "children.update",
      payload: updateUnitPayload.parse({
        entityId: child.id,
        expectedVersion: child.version,
        changes,
      }),
    };
  }

  return {
    operation: "children.update",
    payload: updateStepPayload.parse({
      entityId: child.id,
      expectedVersion: child.version,
      pathId: parent.id,
      expectedPathVersion: parent.version,
      changes,
    }),
  };
}

export function buildGrowthChildProgressDraft(
  resourceType: GrowthChildResourceType,
  parent: GrowthChildParent,
  child: GrowthChild,
  status: GrowthChildStatus,
) {
  if (status === child.status) {
    throw new Error("Select a different status.");
  }

  const payload = {
    entityId: child.id,
    expectedVersion: child.version,
    status,
  };

  return {
    operation: "children.progress",
    payload: resourceType === "learning-item"
      ? progressUnitPayload.parse(payload)
      : progressStepPayload.parse({
          ...payload,
          pathId: parent.id,
          expectedPathVersion: parent.version,
        }),
  };
}

export function buildGrowthPathReorderDraft(
  parent: GrowthChildParent,
  child: SharedGrowthPathStep,
  order: number,
) {
  if (order === child.order) {
    throw new Error("Select a different position.");
  }

  return {
    operation: "children.reorder",
    payload: reorderStepPayload.parse({
      entityId: child.id,
      expectedVersion: child.version,
      pathId: parent.id,
      expectedPathVersion: parent.version,
      order,
    }),
  };
}
