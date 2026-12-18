import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  createSkillDraft,
  isSkillDraftDirty,
} from "../components/skills/skillEditorTypes";

import {
  buildSkillCreationRequest,
  buildSkillUpdateRequest,
  getSkillEditableChanges,
  hasSkillEditableChanges,
} from "./skillEditorRequests";

import {
  getSkillDependencyCandidates,
  skillDependencyReaches,
} from "./skillDependencies";

import {
  filterSkillCatalog,
  getSkillStatistics,
  getSkillTargetProgress,
} from "./skillPresentation";

const timestamp = "2026-12-17T12:00:00.000Z";

const operationId =
  "00000000-0000-4000-8000-000000000001";

function skill(
  id: string,
  changes: Partial<GrowthSkill> = {},
): GrowthSkill {
  return {
    id,
    userId: "user-1",
    title: id,
    normalizedTitle: id.toLowerCase(),
    createdAt: timestamp,
    updatedAt: timestamp,
    schemaVersion: 1,
    version: 1,
    currentProficiency: 0,
    favorite: false,
    tagIds: [],
    dependencyIds: [],
    ...changes,
  };
}

describe("Skill editor drafts", () => {
  it("creates an empty draft", () => {
    expect(createSkillDraft()).toEqual({
      title: "",
      description: "",
      organization: null,
      tagIds: [],
      favorite: false,
      targetProficiency: null,
      dependencyIds: [],
    });
  });

  it("copies existing editable fields", () => {
    const original = skill("Guitar", {
      description: "Music practice",
      favorite: true,
      targetProficiency: 3,
    });

    expect(createSkillDraft(original)).toMatchObject({
      title: "Guitar",
      description: "Music practice",
      favorite: true,
      targetProficiency: 3,
    });
  });

  it("does not mutate original associations", () => {
    const original = skill("Guitar", {
      tagIds: ["tag-1"],
      dependencyIds: ["skill-1"],
    });

    const draft = createSkillDraft(original);

    draft.tagIds.push("tag-2");
    draft.dependencyIds.push("skill-2");

    expect(original.tagIds).toEqual(["tag-1"]);
    expect(original.dependencyIds).toEqual(["skill-1"]);
  });

  it("recognizes an unchanged draft", () => {
    expect(
      isSkillDraftDirty(
        createSkillDraft(),
        createSkillDraft(),
      ),
    ).toBe(false);
  });

  it("recognizes edited fields", () => {
    const initial = createSkillDraft();

    expect(
      isSkillDraftDirty(initial, {
        ...initial,
        title: "Guitar",
      }),
    ).toBe(true);
  });

  it("ignores association ordering", () => {
    const initial = {
      ...createSkillDraft(),
      tagIds: ["one", "two"],
    };

    expect(
      isSkillDraftDirty(initial, {
        ...initial,
        tagIds: ["two", "one"],
      }),
    ).toBe(false);
  });
});

describe("Skill creation requests", () => {
  it("creates a valid minimal request", () => {
    const result = buildSkillCreationRequest(
      {
        ...createSkillDraft(),
        title: "  Guitar  ",
      },
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        operationId,
        operationType: "skill.createSkill",
        payload: {
          title: "Guitar",
          tagIds: [],
          favorite: false,
          dependencyIds: [],
        },
      });
    }
  });

  it("rejects an empty title", () => {
    expect(
      buildSkillCreationRequest(
        createSkillDraft(),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("includes optional editable fields", () => {
    const result = buildSkillCreationRequest(
      {
        ...createSkillDraft(),
        title: "Guitar",
        description: "  Practice chords  ",
        favorite: true,
        targetProficiency: 3,
      },
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload).toMatchObject({
        description: "Practice chords",
        favorite: true,
        targetProficiency: 3,
      });
    }
  });
});

describe("Skill update requests", () => {
  it("omits unchanged fields", () => {
    const original = skill("Guitar");

    expect(
      getSkillEditableChanges(
        original,
        createSkillDraft(original),
      ),
    ).toEqual({});
  });

  it("includes only modified fields", () => {
    const original = skill("Guitar");

    expect(
      getSkillEditableChanges(original, {
        ...createSkillDraft(original),
        favorite: true,
      }),
    ).toEqual({
      favorite: true,
    });
  });

  it("clears optional fields explicitly", () => {
    const original = skill("Guitar", {
      description: "Old description",
      targetProficiency: 3,
      organization: {
        kind: "domain",
        id: "music",
      },
    });

    expect(
      getSkillEditableChanges(original, {
        ...createSkillDraft(original),
        description: "",
        targetProficiency: null,
        organization: null,
      }),
    ).toEqual({
      description: null,
      targetProficiency: null,
      organization: null,
    });
  });

  it("recognizes meaningful changes", () => {
    const original = skill("Guitar");

    expect(
      hasSkillEditableChanges(original, {
        ...createSkillDraft(original),
        title: "Acoustic guitar",
      }),
    ).toBe(true);
  });

  it("ignores surrounding title whitespace", () => {
    const original = skill("Guitar");

    expect(
      hasSkillEditableChanges(original, {
        ...createSkillDraft(original),
        title: " Guitar ",
      }),
    ).toBe(false);
  });

  it("rejects an unchanged update", () => {
    const original = skill(operationId);

    expect(
      buildSkillUpdateRequest(
        original,
        createSkillDraft(original),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("preserves entity identity and version", () => {
    const original = skill(operationId, {
      version: 7,
    });

    const result = buildSkillUpdateRequest(
      original,
      {
        ...createSkillDraft(original),
        favorite: true,
      },
      operationId,
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload).toEqual({
        entityId: original.id,
        expectedVersion: 7,
        changes: {
          favorite: true,
        },
      });
    }
  });
});

describe("Skill dependency selection", () => {
  const skills = [
    skill("javascript"),
    skill("typescript", {
      dependencyIds: ["javascript"],
    }),
    skill("react", {
      dependencyIds: ["typescript"],
    }),
    skill("guitar"),
    skill("archived", {
      archivedAt: timestamp,
    }),
  ];

  it("detects direct dependency paths", () => {
    expect(
      skillDependencyReaches(
        skills,
        "typescript",
        "javascript",
      ),
    ).toBe(true);
  });

  it("detects indirect dependency paths", () => {
    expect(
      skillDependencyReaches(
        skills,
        "react",
        "javascript",
      ),
    ).toBe(true);
  });

  it("recognizes unrelated skills", () => {
    expect(
      skillDependencyReaches(
        skills,
        "guitar",
        "javascript",
      ),
    ).toBe(false);
  });

  it("excludes self and circular dependencies", () => {
    expect(
      getSkillDependencyCandidates(
        skills,
        "javascript",
      ).map((item) => item.id),
    ).toEqual(["guitar"]);
  });

  it("allows valid existing dependencies", () => {
    expect(
      getSkillDependencyCandidates(
        skills,
        "typescript",
      ).map((item) => item.id),
    ).toEqual(["javascript", "guitar"]);
  });

  it("excludes archived candidates during creation", () => {
    expect(
      getSkillDependencyCandidates(skills)
        .map((item) => item.id),
    ).toEqual([
      "javascript",
      "typescript",
      "react",
      "guitar",
    ]);
  });

  it("terminates when existing data contains a cycle", () => {
    const cyclic = [
      skill("one", {
        dependencyIds: ["two"],
      }),
      skill("two", {
        dependencyIds: ["one"],
      }),
    ];

    expect(
      skillDependencyReaches(
        cyclic,
        "one",
        "missing",
      ),
    ).toBe(false);
  });
});

describe("Skill catalog presentation", () => {
  const skills = [
    skill("Guitar", {
      favorite: true,
      currentProficiency: 2,
      targetProficiency: 4,
    }),
    skill("JavaScript", {
      currentProficiency: 3,
      targetProficiency: 3,
    }),
    skill("Albanian"),
    skill("Archived skill", {
      archivedAt: timestamp,
    }),
  ];

  it("calculates active skill statistics", () => {
    expect(getSkillStatistics(skills)).toEqual({
      total: 4,
      active: 3,
      archived: 1,
      assessed: 2,
      unassessed: 1,
      favorites: 1,
      withTargets: 2,
      targetsReached: 1,
    });
  });

  it("filters archived skills", () => {
    expect(
      filterSkillCatalog(skills, {
        search: "",
        archive: "archived",
        favorite: "all",
      }).map((item) => item.id),
    ).toEqual(["Archived skill"]);
  });

  it("filters favorites", () => {
    expect(
      filterSkillCatalog(skills, {
        search: "",
        archive: "active",
        favorite: "favorites",
      }).map((item) => item.id),
    ).toEqual(["Guitar"]);
  });

  it("supports case-insensitive search", () => {
    expect(
      filterSkillCatalog(skills, {
        search: "  GUIT  ",
        archive: "all",
        favorite: "all",
      }).map((item) => item.id),
    ).toEqual(["Guitar"]);
  });

  it("calculates target progress", () => {
    expect(
      getSkillTargetProgress(skills[0]),
    ).toBe(50);
  });

  it("caps progress at the target", () => {
    expect(
      getSkillTargetProgress({
        currentProficiency: 4,
        targetProficiency: 2,
      }),
    ).toBe(100);
  });

  it("returns no progress without a target", () => {
    expect(
      getSkillTargetProgress(skills[2]),
    ).toBeNull();
  });
});
