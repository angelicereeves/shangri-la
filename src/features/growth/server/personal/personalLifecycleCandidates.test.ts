import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import type {
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import {
  createGrowthPersonalLifecycleCandidate,
} from "./personalCandidates";

const originalTimestamp =
  "2026-12-17T12:00:00.000Z";

const transitionTimestamp =
  "2026-12-18T12:00:00.000Z";

const context = {
  userId: "personal-user",
  timestamp: transitionTimestamp,
};

const interest: GrowthInterest = {
  id: "interest-1",
  userId: context.userId,
  schemaVersion: GROWTH_SCHEMA_VERSION,
  version: 5,
  createdAt: originalTimestamp,
  updatedAt: originalTimestamp,
  title: "Learn Guitar",
  normalizedTitle: "learn guitar",
  description: "Original description",
  motivation: "Original motivation",
  notes: "Original notes",
  favorite: true,
  organization: {
    kind: "domain",
    id: "domain-1",
  },
  tagIds: ["tag-1", "tag-2"],
};

const developmentArea: GrowthDevelopmentArea = {
  ...interest,
  id: "development-area-1",
  title: "Improve Confidence",
  normalizedTitle: "improve confidence",
  desiredOutcome: "Communicate confidently",
};

describe.each([
  {
    name: "interest",
    entity: interest,
  },
  {
    name: "development area",
    entity: developmentArea,
  },
])(
  "$name lifecycle candidate construction",
  ({ entity }) => {
    it("adds only the archive timestamp", () => {
      expect(
        createGrowthPersonalLifecycleCandidate(
          context,
          entity,
          "archive",
        ),
      ).toStrictEqual({
        ...entity,
        archivedAt: transitionTimestamp,
      });
    });

    it("removes only the archive timestamp", () => {
      const archived = {
        ...entity,
        archivedAt: originalTimestamp,
      };

      expect(
        createGrowthPersonalLifecycleCandidate(
          context,
          archived,
          "restore",
        ),
      ).toStrictEqual(entity);
    });

    it.each([
      "archive",
      "restore",
    ] as const)(
      "preserves controlled metadata during %s",
      (transition) => {
        const stored =
          transition === "archive"
            ? entity
            : {
                ...entity,
                archivedAt: originalTimestamp,
              };

        const candidate =
          createGrowthPersonalLifecycleCandidate(
            context,
            stored,
            transition,
          );

        expect(candidate).toMatchObject({
          id: stored.id,
          userId: stored.userId,
          schemaVersion: stored.schemaVersion,
          version: stored.version,
          createdAt: stored.createdAt,
          updatedAt: stored.updatedAt,
        });
      },
    );

    it.each([
      "archive",
      "restore",
    ] as const)(
      "does not mutate frozen input during %s",
      (transition) => {
        const stored = structuredClone(
          transition === "archive"
            ? entity
            : {
                ...entity,
                archivedAt: originalTimestamp,
              },
        );

        const original =
          structuredClone(stored);

        Object.freeze(stored.tagIds);
        Object.freeze(stored.organization);
        Object.freeze(stored);

        const candidate =
          createGrowthPersonalLifecycleCandidate(
            context,
            stored,
            transition,
          );

        expect(stored).toStrictEqual(original);

        expect(candidate).not.toBe(stored);
      },
    );

    it.each([
      "archive",
      "restore",
    ] as const)(
      "isolates nested associations during %s",
      (transition) => {
        const stored = structuredClone(
          transition === "archive"
            ? entity
            : {
                ...entity,
                archivedAt: originalTimestamp,
              },
        );

        const candidate =
          createGrowthPersonalLifecycleCandidate(
            context,
            stored,
            transition,
          );

        expect(candidate.tagIds)
          .not.toBe(stored.tagIds);

        expect(candidate.organization)
          .not.toBe(stored.organization);

        candidate.tagIds.push("new-tag");

        if (candidate.organization) {
          candidate.organization = {
            ...candidate.organization,
            id: "different-domain",
          };
        }

        expect(stored.tagIds).toEqual([
          "tag-1",
          "tag-2",
        ]);

        expect(stored.organization).toEqual({
          kind: "domain",
          id: "domain-1",
        });
      },
    );

    it("does not introduce undefined optional properties", () => {
      const minimal = {
        id: entity.id,
        userId: entity.userId,
        schemaVersion: entity.schemaVersion,
        version: entity.version,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
        title: entity.title,
        normalizedTitle: entity.normalizedTitle,
        favorite: false,
        tagIds: [],
      };

      const candidate =
        createGrowthPersonalLifecycleCandidate(
          context,
          minimal,
          "archive",
        );

      expect(candidate).toStrictEqual({
        ...minimal,
        archivedAt: transitionTimestamp,
      });
    });
  },
);
