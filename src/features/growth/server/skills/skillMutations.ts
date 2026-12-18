import "server-only";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

export interface GrowthSkillMutationResult {
  readonly entityId: string;
  readonly version: number;
  readonly changed: boolean;
}

import type {
  GrowthSkillRequestFor,
} from "@/lib/validation/growth/skillMutations";

import {
  growthSkillSchema,
} from "@/lib/validation/growth/skills";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  loadGrowthEntity,
  loadGrowthEntityCollection,
  stageGrowthEntityCreation,
  stageGrowthEntityUpdate,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  applyGrowthSkillChanges,
  assertGrowthSkillDependencies,
} from "./skillLogic";

import {
  assertGrowthSkillAssociations,
} from "./skillAssociations";



type SkillDefinitionRequest =
  | GrowthSkillRequestFor<"skill.createSkill">
  | GrowthSkillRequestFor<"skill.updateSkill">
  | GrowthSkillRequestFor<"skill.archiveSkill">
  | GrowthSkillRequestFor<"skill.restoreSkill">;

/* =========================================================
   Dependency validation
========================================================= */

async function validateDependencies(
  context: GrowthPersistenceContext,
  candidate: GrowthSkill,
  previous?: GrowthSkill,
): Promise<void> {
  if (
    previous &&
    isDeepStrictEqual(
      candidate.dependencyIds,
      previous.dependencyIds,
    )
  ) {
    return;
  }

  if (candidate.dependencyIds.length === 0) {
    return;
  }

  const skills = await loadGrowthEntityCollection(
    context,
    COLLECTIONS.GROWTH_SKILLS,
    growthSkillSchema,
  );

  assertGrowthSkillDependencies(
    candidate,
    skills,
    previous?.dependencyIds,
  );
}

/* =========================================================
   Skill creation
========================================================= */

async function createSkill(
  context: GrowthPersistenceContext,
  request: GrowthSkillRequestFor<"skill.createSkill">,
  entityId: string,
): Promise<GrowthSkillMutationResult> {
  const payload = request.payload;

  const candidate: GrowthSkill = {
    ...payload,

    ...createGrowthEntityMetadata({
      documentId: entityId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    normalizedTitle:
      normalizeGrowthText(payload.title),

    currentProficiency: 0,
  };

  await assertGrowthSkillAssociations(
    context,
    candidate,
  );

  await validateDependencies(
    context,
    candidate,
  );

  const entity = stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_SKILLS,
    candidate,
    growthSkillSchema,
  );

  return {
    entityId: entity.id,
    version: entity.version,
    changed: true,
  };
}

/* =========================================================
   Skill updates
========================================================= */

async function updateSkill(
  context: GrowthPersistenceContext,
  request: GrowthSkillRequestFor<"skill.updateSkill">,
): Promise<GrowthSkillMutationResult> {
  const {
    entityId,
    expectedVersion,
    changes,
  } = request.payload;

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_SKILLS,
    entityId,
    growthSkillSchema,
    {
      archive: "active",
      expectedVersion,
    },
  );

  const { candidate } = applyGrowthSkillChanges(
    loaded.entity,
    changes,
  );

  await assertGrowthSkillAssociations(
    context,
    candidate,
    loaded.entity,
  );

  await validateDependencies(
    context,
    candidate,
    loaded.entity,
  );

  const result = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthSkillSchema,
  );

  return {
    entityId: result.entity.id,
    version: result.entity.version,
    changed: result.changed,
  };
}

/* =========================================================
   Skill lifecycle
========================================================= */

async function changeSkillLifecycle(
  context: GrowthPersistenceContext,
  request:
    | GrowthSkillRequestFor<"skill.archiveSkill">
    | GrowthSkillRequestFor<"skill.restoreSkill">,
): Promise<GrowthSkillMutationResult> {
  const {
    entityId,
    expectedVersion,
  } = request.payload;

  const archiving =
    request.operationType === "skill.archiveSkill";

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_SKILLS,
    entityId,
    growthSkillSchema,
    {
      archive: archiving ? "active" : "archived",
      expectedVersion,
    },
  );

  const candidate = structuredClone(loaded.entity);

  if (archiving) {
    candidate.archivedAt = context.timestamp;
  } else {
    delete candidate.archivedAt;
  }

  const result = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthSkillSchema,
  );

  return {
    entityId: result.entity.id,
    version: result.entity.version,
    changed: result.changed,
  };
}

/* =========================================================
   Skill definition dispatch
========================================================= */

export async function executeGrowthSkillDefinition(
  context: GrowthPersistenceContext,
  request: SkillDefinitionRequest,
  generateEntityId: () => string,
): Promise<GrowthSkillMutationResult> {
  switch (request.operationType) {
    case "skill.createSkill":
      return createSkill(
        context,
        request,
        generateEntityId(),
      );

    case "skill.updateSkill":
      return updateSkill(
        context,
        request,
      );

    case "skill.archiveSkill":
    case "skill.restoreSkill":
      return changeSkillLifecycle(
        context,
        request,
      );
  }
}
