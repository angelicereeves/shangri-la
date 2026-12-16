import { isDeepStrictEqual } from "node:util";

import type { z } from "zod";

import type {
  GrowthSkill,
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import type {
  growthSkillChangesSchema,
  growthAssessmentChangesSchema,
} from "@/lib/validation/growth/skillMutations";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

type SkillChanges =
  z.output<typeof growthSkillChangesSchema>;

type AssessmentChanges =
  z.output<typeof growthAssessmentChangesSchema>;

/* =========================================================
   Skill definition changes
========================================================= */

export function applyGrowthSkillChanges(
  stored: GrowthSkill,
  changes: SkillChanges,
): {
  candidate: GrowthSkill;
  changed: boolean;
} {
  const candidate = structuredClone(stored);

  if (changes.title !== undefined) {
    candidate.title = changes.title;

    candidate.normalizedTitle =
      normalizeGrowthText(changes.title);
  }

  if (changes.description === null) {
    delete candidate.description;
  } else if (changes.description !== undefined) {
    candidate.description = changes.description;
  }

  if (changes.organization === null) {
    delete candidate.organization;
  } else if (changes.organization !== undefined) {
    candidate.organization =
      structuredClone(changes.organization);
  }

  if (changes.tagIds !== undefined) {
    candidate.tagIds = [...changes.tagIds];
  }

  if (changes.favorite !== undefined) {
    candidate.favorite = changes.favorite;
  }

  if (changes.targetProficiency === null) {
    delete candidate.targetProficiency;
  } else if (
    changes.targetProficiency !== undefined
  ) {
    candidate.targetProficiency =
      changes.targetProficiency;
  }

  if (changes.dependencyIds !== undefined) {
    candidate.dependencyIds = [
      ...changes.dependencyIds,
    ];
  }

  return {
    candidate,
    changed: !isDeepStrictEqual(
      stored,
      candidate,
    ),
  };
}

/* =========================================================
   Assessment corrections
========================================================= */

export function applyGrowthAssessmentChanges(
  stored: GrowthSkillAssessment,
  changes: AssessmentChanges,
): {
  candidate: GrowthSkillAssessment;
  changed: boolean;
} {
  if (stored.status !== "recorded") {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "A voided assessment must be restored before correction.",
    );
  }

  const candidate = structuredClone(stored);

  if (changes.proficiency !== undefined) {
    candidate.proficiency = changes.proficiency;
  }

  if (changes.assessedAt !== undefined) {
    candidate.assessedAt = changes.assessedAt;
  }

  if (changes.notes === null) {
    delete candidate.notes;
  } else if (changes.notes !== undefined) {
    candidate.notes = changes.notes;
  }

  if (changes.evidence === null) {
    delete candidate.evidence;
  } else if (changes.evidence !== undefined) {
    candidate.evidence = changes.evidence;
  }

  return {
    candidate,
    changed: !isDeepStrictEqual(
      stored,
      candidate,
    ),
  };
}

/* =========================================================
   Current proficiency projection
========================================================= */

function compareText(
  first: string,
  second: string,
): number {
  return first < second
    ? -1
    : first > second
      ? 1
      : 0;
}

function compareAssessments(
  first: GrowthSkillAssessment,
  second: GrowthSkillAssessment,
): number {
  return (
    compareText(
      first.assessedAt,
      second.assessedAt,
    ) ||
    compareText(
      first.createdAt,
      second.createdAt,
    ) ||
    compareText(first.id, second.id)
  );
}

export function projectGrowthSkillProficiency(
  skill: GrowthSkill,
  assessments: readonly GrowthSkillAssessment[],
): {
  candidate: GrowthSkill;
  changed: boolean;
} {
  let latest: GrowthSkillAssessment | undefined;

  const seen = new Set<string>();

  for (const assessment of assessments) {
    if (
      assessment.skillId !== skill.id ||
      assessment.userId !== skill.userId
    ) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Assessment does not belong to the skill.",
      );
    }

    if (seen.has(assessment.id)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Duplicate skill assessment identifier.",
      );
    }

    seen.add(assessment.id);

    if (assessment.status !== "recorded") {
      continue;
    }

    if (
      latest === undefined ||
      compareAssessments(assessment, latest) > 0
    ) {
      latest = assessment;
    }
  }

  const candidate = structuredClone(skill);

  candidate.currentProficiency =
    latest?.proficiency ?? 0;

  if (latest) {
    candidate.currentAssessmentId = latest.id;
  } else {
    delete candidate.currentAssessmentId;
  }

  return {
    candidate,
    changed: !isDeepStrictEqual(
      skill,
      candidate,
    ),
  };
}

/* =========================================================
   Dependency graph validation
========================================================= */

export function assertGrowthSkillDependencies(
  candidate: GrowthSkill,
  skills: readonly GrowthSkill[],
  previousDependencyIds: readonly string[] = [],
): void {
  const graph = new Map<string, GrowthSkill>();

  for (const skill of skills) {
    if (skill.userId !== candidate.userId) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Skill graph contains another user's record.",
      );
    }

    if (graph.has(skill.id)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Skill graph contains duplicate identifiers.",
      );
    }

    graph.set(skill.id, skill);
  }

  graph.set(candidate.id, candidate);

  const previous = new Set(
    previousDependencyIds,
  );

  for (const dependencyId of candidate.dependencyIds) {
    if (dependencyId === candidate.id) {
      throw new GrowthDomainError(
        "DEPENDENCY_CYCLE",
        "A skill cannot depend on itself.",
      );
    }

    const dependency = graph.get(dependencyId);

    if (!dependency) {
      throw new GrowthDomainError(
        "REFERENCE_NOT_FOUND",
        "A prerequisite skill does not exist.",
      );
    }

    if (
      dependency.archivedAt !== undefined &&
      !previous.has(dependencyId)
    ) {
      throw new GrowthDomainError(
        "REFERENCE_ARCHIVED",
        "An archived skill cannot be selected as a new prerequisite.",
      );
    }
  }

  const visited = new Set<string>();
  const pending = [...candidate.dependencyIds];

  while (pending.length > 0) {
    const id = pending.pop()!;

    if (id === candidate.id) {
      throw new GrowthDomainError(
        "DEPENDENCY_CYCLE",
        "Skill dependencies would create a cycle.",
      );
    }

    if (visited.has(id)) {
      continue;
    }

    visited.add(id);

    const dependency = graph.get(id);

    if (!dependency) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Skill graph contains a missing prerequisite.",
      );
    }

    for (const next of dependency.dependencyIds) {
      pending.push(next);
    }
  }
}
