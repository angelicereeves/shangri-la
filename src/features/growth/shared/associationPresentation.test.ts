import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createGrowthAssociationIndex,
  getGrowthAssociationDisplayLabel,
  limitGrowthAssociationLabels,
  resolveGrowthAssociations,
  type GrowthAssociationReferences,
  type GrowthAssociationSources,
} from "./associationPresentation";

const sources: GrowthAssociationSources = {
  organizationOptions: [
    {
      reference: {
        kind: "domain",
        id: "shared-id",
      },
      label: "Technology",
      available: true,
    },
    {
      reference: {
        kind: "category",
        id: "shared-id",
      },
      label: "Technology / Software Development",
      available: false,
    },
  ],
  tagOptions: [
    {
      id: "tag-1",
      name: "High Priority",
      available: true,
      color: "#22c55e",
    },
    {
      id: "tag-2",
      name: "Previous Priority",
      available: false,
    },
  ],
  skills: [
    {
      id: "skill-1",
      title: "React",
    },
    {
      id: "skill-2",
      title: "JavaScript",
      archivedAt: "2026-12-17T12:00:00.000Z",
    },
  ],
  organizationReady: true,
  skillsReady: true,
};

const references: GrowthAssociationReferences = {
  organization: {
    kind: "domain",
    id: "shared-id",
  },
  tagIds: ["tag-1", "tag-2"],
  skillIds: ["skill-1", "skill-2"],
};

function resolve(
  input: GrowthAssociationReferences = references,
  overrides: Partial<GrowthAssociationSources> = {},
) {
  return resolveGrowthAssociations(
    input,
    createGrowthAssociationIndex({
      ...sources,
      ...overrides,
    }),
  );
}

describe("Growth association presentation", () => {
  it("resolves organization names", () => {
    expect(resolve().organization).toEqual({
      key: "domain:shared-id",
      label: "Technology",
      status: "active",
    });
  });

  it("distinguishes organization kinds with identical IDs", () => {
    const result = resolve({
      ...references,
      organization: {
        kind: "category",
        id: "shared-id",
      },
    });

    expect(result.organization?.label).toBe(
      "Technology / Software Development",
    );

    expect(result.organization?.status).toBe(
      "archived",
    );
  });

  it("resolves skill names", () => {
    expect(
      resolve().skills.map((skill) => skill.label),
    ).toEqual(["React", "JavaScript"]);
  });

  it("identifies archived skills", () => {
    expect(resolve().skills[1].status).toBe(
      "archived",
    );
  });

  it("preserves tag colors", () => {
    expect(resolve().tags[0].color).toBe(
      "#22c55e",
    );
  });

  it("identifies archived tags", () => {
    expect(resolve().tags[1].status).toBe(
      "archived",
    );
  });

  it("supports empty associations", () => {
    const result = resolve({
      tagIds: [],
      skillIds: [],
    });

    expect(result.organization).toBeNull();
    expect(result.tags).toEqual([]);
    expect(result.skills).toEqual([]);
  });

  it("does not expose missing reference IDs as labels", () => {
    const result = resolve({
      organization: {
        kind: "domain",
        id: "missing-domain",
      },
      tagIds: ["missing-tag"],
      skillIds: ["missing-skill"],
    });

    expect(result.organization?.label).toBe(
      "Unavailable organization",
    );

    expect(result.tags[0].label).toBe(
      "Unavailable tag",
    );

    expect(result.skills[0].label).toBe(
      "Unavailable skill",
    );
  });

  it("distinguishes missing data from unverified data", () => {
    const result = resolve(
      references,
      {
        organizationOptions: [],
        tagOptions: [],
        skills: [],
        organizationReady: false,
        skillsReady: false,
      },
    );

    expect(result.organization?.status).toBe(
      "unverified",
    );

    expect(result.tags[0].status).toBe(
      "unverified",
    );

    expect(result.skills[0].status).toBe(
      "unverified",
    );
  });

  it("retains previously loaded names during refresh", () => {
    const result = resolve(
      references,
      {
        organizationReady: false,
        skillsReady: false,
      },
    );

    expect(result.organization?.label).toBe(
      "Technology",
    );

    expect(result.skills[0].label).toBe("React");
    expect(result.organizationCurrent).toBe(false);
    expect(result.skillsCurrent).toBe(false);
  });

  it("tracks source readiness independently", () => {
    const result = resolve(
      references,
      {
        organizationReady: true,
        skillsReady: false,
      },
    );

    expect(result.organizationCurrent).toBe(true);
    expect(result.skillsCurrent).toBe(false);
  });

  it("deduplicates associations without changing order", () => {
    const result = resolve({
      tagIds: ["tag-2", "tag-1", "tag-2"],
      skillIds: ["skill-2", "skill-1", "skill-2"],
    });

    expect(
      result.tags.map((tag) => tag.label),
    ).toEqual([
      "Previous Priority",
      "High Priority",
    ]);

    expect(
      result.skills.map((skill) => skill.label),
    ).toEqual([
      "JavaScript",
      "React",
    ]);
  });

  it("adds a textual archived indicator", () => {
    expect(
      getGrowthAssociationDisplayLabel(
        resolve().skills[1],
      ),
    ).toBe("JavaScript (archived)");
  });

  it("does not modify active labels", () => {
    expect(
      getGrowthAssociationDisplayLabel(
        resolve().skills[0],
      ),
    ).toBe("React");
  });

  it("limits compact groups to three associations", () => {
    const associations = [
      ...resolve().skills,
      ...resolve().tags,
    ];

    const result = limitGrowthAssociationLabels(
      associations,
      true,
    );

    expect(result.visible).toHaveLength(3);
    expect(result.remaining).toBe(1);
  });

  it("preserves all associations in expanded mode", () => {
    const associations = [
      ...resolve().skills,
      ...resolve().tags,
    ];

    const result = limitGrowthAssociationLabels(
      associations,
      false,
    );

    expect(result.visible).toEqual(associations);
    expect(result.remaining).toBe(0);
  });

  it("handles empty compact groups", () => {
    expect(
      limitGrowthAssociationLabels([], true),
    ).toEqual({
      visible: [],
      remaining: 0,
    });
  });
});
