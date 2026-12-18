import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  growthSkillAssessmentSchema,
} from "@/lib/validation/growth/skills";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

const mocks = vi.hoisted(() => ({
  growthCollection: vi.fn(),
  getDocsFromServer: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
}));

vi.mock("@/lib/firebase/growthReferences", () => ({
  growthCollection: mocks.growthCollection,
}));

vi.mock("firebase/firestore", () => ({
  getDocsFromServer: mocks.getDocsFromServer,
  query: mocks.query,
  where: mocks.where,
}));

import {
  readGrowthSkills,
  readGrowthSkillAssessments,
  readGrowthSkillAssessmentRevisions,
} from "./skillReadService";

const USER = "user-001";
const TIME = "2026-12-16T12:00:00.000Z";
const EARLIER = "2026-12-15T12:00:00.000Z";

function metadata(id: string) {
  return {
    id,
    userId: USER,
    schemaVersion: 1,
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
  };
}

function document(
  id: string,
  data: Record<string, unknown>,
) {
  return {
    id,
    data: () => structuredClone(data),
  };
}

function skill(
  id = "skill-001",
  changes: Record<string, unknown> = {},
) {
  return document(id, {
    ...metadata(id),
    title: "TypeScript",
    normalizedTitle: "typescript",
    favorite: false,
    tagIds: [],
    dependencyIds: [],
    currentProficiency: 0,
    ...changes,
  });
}

function assessment(
  changes: Record<string, unknown> = {},
) {
  return growthSkillAssessmentSchema.parse({
    ...metadata("assessment-001"),
    skillId: "skill-001",
    proficiency: 3,
    assessedAt: EARLIER,
    status: "recorded",
    currentRevisionId: "revision-001",
    revisionNumber: 1,
    ...changes,
  });
}

function revision(
  changes: Record<string, unknown> = {},
) {
  return document("revision-001", {
    id: "revision-001",
    userId: USER,
    schemaVersion: 1,
    entityType: "skill-assessment",
    entityId: "assessment-001",
    operationId: "operation-001",
    recordedAt: TIME,
    revisionNumber: 1,
    action: "created",
    snapshot: {
      skillId: "skill-001",
      proficiency: 3,
      assessedAt: EARLIER,
      status: "recorded",
    },
    ...changes,
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  mocks.growthCollection.mockImplementation(
    (userId, collectionName) => ({
      userId,
      collectionName,
    }),
  );

  mocks.where.mockImplementation(
    (field, operator, value) => ({
      field,
      operator,
      value,
    }),
  );

  mocks.query.mockImplementation(
    (reference, ...constraints) => ({
      reference,
      constraints,
    }),
  );

  mocks.getDocsFromServer.mockResolvedValue({
    docs: [],
  });
});

describe("Growth Skills read service", () => {
  it("retrieves only the owner's Skills collection", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [skill()],
    });

    const result = await readGrowthSkills(USER);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("skill-001");

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_SKILLS,
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledTimes(1);

    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("includes archived skills by default", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        skill("active"),
        skill("archived", {
          archivedAt: TIME,
        }),
      ],
    });

    expect(await readGrowthSkills(USER))
      .toHaveLength(2);
  });

  it("applies archive filtering after retrieval", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [
        skill("active"),
        skill("archived", {
          archivedAt: TIME,
        }),
      ],
    });

    const result = await readGrowthSkills(
      USER,
      { archive: "active" },
    );

    expect(result.map((item) => item.id))
      .toEqual(["active"]);
  });

  it("scopes assessment retrieval to the selected skill", async () => {
    const stored = assessment();

    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [document(stored.id, { ...stored })],
    });

    const result =
      await readGrowthSkillAssessments(
        USER,
        "skill-001",
      );

    expect(result).toEqual([stored]);

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
      );

    expect(mocks.where)
      .toHaveBeenCalledExactlyOnceWith(
        "skillId",
        "==",
        "skill-001",
      );

    expect(mocks.getDocsFromServer)
      .toHaveBeenCalledWith({
        reference: {
          userId: USER,
          collectionName:
            COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
        },
        constraints: [{
          field: "skillId",
          operator: "==",
          value: "skill-001",
        }],
      });
  });

  it("scopes revision retrieval by entity type and identifier", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [revision()],
    });

    const result =
      await readGrowthSkillAssessmentRevisions(
        USER,
        "assessment-001",
      );

    expect(result).toHaveLength(1);

    expect(mocks.growthCollection)
      .toHaveBeenCalledExactlyOnceWith(
        USER,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
      );

    expect(mocks.where.mock.calls).toEqual([
      ["entityType", "==", "skill-assessment"],
      ["entityId", "==", "assessment-001"],
    ]);
  });

  it("accepts revision history matching the current assessment", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [revision()],
    });

    const result =
      await readGrowthSkillAssessmentRevisions(
        USER,
        "assessment-001",
        { assessment: assessment() },
      );

    expect(result[0].id).toBe("revision-001");
  });

  it("rejects a missing current revision", async () => {
    await expect(
      readGrowthSkillAssessmentRevisions(
        USER,
        "assessment-001",
        { assessment: assessment() },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects an inconsistent revision pointer", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [revision()],
    });

    await expect(
      readGrowthSkillAssessmentRevisions(
        USER,
        "assessment-001",
        {
          assessment: assessment({
            currentRevisionId: "different-revision",
          }),
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects a revision snapshot inconsistent with the assessment", async () => {
    mocks.getDocsFromServer.mockResolvedValueOnce({
      docs: [revision()],
    });

    await expect(
      readGrowthSkillAssessmentRevisions(
        USER,
        "assessment-001",
        {
          assessment: assessment({
            proficiency: 5,
          }),
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects an unrelated assessment before reading", async () => {
    await expect(
      readGrowthSkillAssessmentRevisions(
        USER,
        "different-assessment",
        { assessment: assessment() },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects invalid archive filters before reading", async () => {
    await expect(
      readGrowthSkills(USER, {
        archive: "invalid" as GrowthArchiveFilter,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  const readers = [
    {
      name: "skills",
      read: (userId: string, signal?: AbortSignal) =>
        readGrowthSkills(userId, { signal }),
    },
    {
      name: "assessments",
      read: (userId: string, signal?: AbortSignal) =>
        readGrowthSkillAssessments(
          userId,
          "skill-001",
          { signal },
        ),
    },
    {
      name: "revisions",
      read: (userId: string, signal?: AbortSignal) =>
        readGrowthSkillAssessmentRevisions(
          userId,
          "assessment-001",
          { signal },
        ),
    },
  ];

  describe.each(readers)("$name retrieval", ({ read }) => {
    it("rejects invalid user identifiers before reading", async () => {
      await expect(
        read(""),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(mocks.growthCollection)
        .not.toHaveBeenCalled();

      expect(mocks.getDocsFromServer)
        .not.toHaveBeenCalled();
    });

    it("rejects requests cancelled before retrieval", async () => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        read(USER, controller.signal),
      ).rejects.toBeInstanceOf(
        RequestCancelledError,
      );

      expect(mocks.getDocsFromServer)
        .not.toHaveBeenCalled();
    });

    it("does not return results cancelled during retrieval", async () => {
      const controller = new AbortController();

      let completeRead!: (
        value: { docs: [] },
      ) => void;

      mocks.getDocsFromServer.mockImplementationOnce(
        () => new Promise<{ docs: [] }>(
          (resolve) => {
            completeRead = resolve;
          },
        ),
      );

      const pending = read(
        USER,
        controller.signal,
      );

      const assertion = expect(pending)
        .rejects.toBeInstanceOf(
          RequestCancelledError,
        );

      controller.abort();
      completeRead({ docs: [] });

      await assertion;
    });

    it("propagates Firestore failures", async () => {
      const failure = new Error(
        "Firestore unavailable",
      );

      mocks.getDocsFromServer
        .mockRejectedValueOnce(failure);

      await expect(read(USER))
        .rejects.toBe(failure);
    });

    it("rejects malformed stored documents", async () => {
      mocks.getDocsFromServer.mockResolvedValueOnce({
        docs: [
          document("invalid", {
            id: "invalid",
            userId: USER,
          }),
        ],
      });

      await expect(read(USER))
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
    });
  });

  it("rejects invalid skill identifiers before assessment retrieval", async () => {
    await expect(
      readGrowthSkillAssessments(USER, ""),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });

  it("rejects invalid assessment identifiers before revision retrieval", async () => {
    await expect(
      readGrowthSkillAssessmentRevisions(USER, ""),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(mocks.getDocsFromServer)
      .not.toHaveBeenCalled();
  });
});
