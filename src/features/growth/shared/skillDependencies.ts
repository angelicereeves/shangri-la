import type {
  GrowthSkill,
} from "@/types/growth/skills";

export function skillDependencyReaches(
  skills: readonly GrowthSkill[],
  startingId: string,
  targetId: string,
): boolean {
  const byId = new Map(
    skills.map((skill) => [skill.id, skill]),
  );

  const visited = new Set<string>();
  const pending = [startingId];

  while (pending.length > 0) {
    const currentId = pending.pop();

    if (currentId === undefined) {
      continue;
    }

    if (currentId === targetId) {
      return true;
    }

    if (visited.has(currentId)) {
      continue;
    }

    visited.add(currentId);

    const skill = byId.get(currentId);

    if (skill) {
      pending.push(...skill.dependencyIds);
    }
  }

  return false;
}

export function getSkillDependencyCandidates(
  skills: readonly GrowthSkill[],
  editingSkillId?: string,
): GrowthSkill[] {
  return skills.filter((skill) => {
    if (skill.archivedAt !== undefined) {
      return false;
    }

    if (skill.id === editingSkillId) {
      return false;
    }

    if (
      editingSkillId !== undefined &&
      skillDependencyReaches(
        skills,
        skill.id,
        editingSkillId,
      )
    ) {
      return false;
    }

    return true;
  });
}
