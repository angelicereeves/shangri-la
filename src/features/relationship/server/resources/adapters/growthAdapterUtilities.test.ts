vi.mock("server-only", () => ({}));

import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  DocumentSnapshot,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  GROWTH_SCHEMA_VERSION,
} from "@/config/growth";

import {
  growthInterestSchema,
} from "@/lib/validation/growth/personal";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  GROWTH_RESOURCE_DEFINITIONS,
} from "../../../shared/resources/growthResourceDefinitions";

import {
  GROWTH_SHAREABLE_COLLECTIONS,
  resolveGrowthShareableCollection,
  assertGrowthAdapterReference,
  readGrowthResourceSnapshot,
} from "./growthAdapterUtilities";

const timestamp = "2026-12-28T12:00:00.000Z";

const ownerUserId = "owner-one";
const resourceId = "interest-one";

function makeDocument(
  overrides: Record<string, unknown> = {},
) {
  return {
    id: resourceId,
    userId: ownerUserId,
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 3,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "Playing guitar",
    normalizedTitle:
      normalizeGrowthText("Playing guitar"),
    description: "Explore music",
    motivation: "private-motivation",
    notes: "private-notes",
    favorite: false,
    tagIds: [],
    ...overrides,
  };
}

function makeSnapshot(
  data: unknown,
  options: {
    id?: string;
    exists?: boolean;
  } = {},
): DocumentSnapshot {
  return {
    id: options.id ?? resourceId,
    exists: options.exists ?? true,
    data: vi.fn(() => data),
  } as unknown as DocumentSnapshot;
}

const reference: RelationshipResourceReference = {
  module: "growth",
  resourceType: "interest",
  ownerUserId,
  resourceId,
};

function readSnapshot(
  snapshot: DocumentSnapshot,
  owner = ownerUserId,
) {
  return readGrowthResourceSnapshot(
    snapshot,
    owner,
    growthInterestSchema,
  );
}

describe("Growth shareable collection allowlist", () => {
  it("contains exactly the seven approved resource types", () => {
    expect(GROWTH_SHAREABLE_COLLECTIONS).toEqual({
      skill: COLLECTIONS.GROWTH_SKILLS,
      "learning-item": COLLECTIONS.GROWTH_LEARNING_ITEMS,
      path: COLLECTIONS.GROWTH_PATHS,
      interest: COLLECTIONS.GROWTH_INTERESTS,
      "development-area": COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
      "career-direction": COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
      "career-role": COLLECTIONS.GROWTH_CAREER_ROLES,
    });
  });

  it.each(
    Object.entries(GROWTH_SHAREABLE_COLLECTIONS),
  )(
    "resolves approved resource type %s",
    (resourceType, collection) => {
      expect(
        resolveGrowthShareableCollection(resourceType),
      ).toBe(collection);
    },
  );

  it.each([
    "domain",
    "category",
    "subcategory",
    "tag",
    "skill-assessment",
    "learning-unit",
    "learning-progress-event",
    "practice-session",
    "practice-timer",
    "path-step",
    "path-event",
    "career-history",
    "record-revision",
    "operation-receipt",
    "unique-key",
    "company",
    "job-application",
    "interview",
    "offer",
    "credential",
    "project",
    "resource",
    "journal-entry",
    "__proto__",
    "constructor",
    "toString",
    "",
    null,
    undefined,
    123,
  ])(
    "rejects unsupported resource type %s",
    (resourceType) => {
      expect(() =>
        resolveGrowthShareableCollection(resourceType),
      ).toThrow();
    },
  );

  it("prevents modification of the collection allowlist", () => {
    expect(
      Object.isFrozen(GROWTH_SHAREABLE_COLLECTIONS),
    ).toBe(true);
  });
});

describe("Growth adapter reference integrity", () => {
  it("accepts a matching Growth resource reference", () => {
    expect(() =>
      assertGrowthAdapterReference(
        GROWTH_RESOURCE_DEFINITIONS.interest,
        reference,
      ),
    ).not.toThrow();
  });

  it("rejects a mismatched resource type", () => {
    expect(() =>
      assertGrowthAdapterReference(
        GROWTH_RESOURCE_DEFINITIONS.skill,
        reference,
      ),
    ).toThrow();
  });

  it("rejects a cross-module resource reference", () => {
    expect(() =>
      assertGrowthAdapterReference(
        GROWTH_RESOURCE_DEFINITIONS.interest,
        {
          ...reference,
          module: "goals",
        },
      ),
    ).toThrow();
  });

  it.each([
    "",
    " ",
    "../owner",
    "owner/another",
    ".",
    "..",
    "__reserved__",
  ])(
    "rejects invalid owner identifier %s",
    (ownerUserId) => {
      expect(() =>
        assertGrowthAdapterReference(
          GROWTH_RESOURCE_DEFINITIONS.interest,
          {
            ...reference,
            ownerUserId,
          },
        ),
      ).toThrow();
    },
  );

  it.each([
    "",
    " ",
    "../resource",
    "resource/another",
    ".",
    "..",
    "__reserved__",
  ])(
    "rejects invalid resource identifier %s",
    (resourceId) => {
      expect(() =>
        assertGrowthAdapterReference(
          GROWTH_RESOURCE_DEFINITIONS.interest,
          {
            ...reference,
            resourceId,
          },
        ),
      ).toThrow();
    },
  );
});

describe("canonical Growth snapshot retrieval", () => {
  it("returns a valid canonical document", () => {
    const document = makeDocument();

    expect(
      readSnapshot(makeSnapshot(document)),
    ).toEqual(
      growthInterestSchema.parse(document),
    );
  });

  it("returns null for a missing document", () => {
    const snapshot = makeSnapshot(undefined, {
      exists: false,
    });

    expect(readSnapshot(snapshot)).toBeNull();

    expect(snapshot.data).not.toHaveBeenCalled();
  });

  it("preserves authoritative entity versions", () => {
    expect(
      readSnapshot(
        makeSnapshot(
          makeDocument({ version: 17 }),
        ),
      )?.version,
    ).toBe(17);
  });

  it("preserves archived state for downstream visibility checks", () => {
    expect(
      readSnapshot(
        makeSnapshot(
          makeDocument({
            archivedAt: timestamp,
          }),
        ),
      )?.archivedAt,
    ).toBe(timestamp);
  });

  it("rejects mismatched stored ownership", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            userId: "another-owner",
          }),
        ),
      ),
    ).toThrow(
      "Stored resource integrity validation failed.",
    );
  });

  it("rejects mismatched document identifiers", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            id: "another-resource",
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects mismatched snapshot identifiers", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument(),
          {
            id: "another-resource",
          },
        ),
      ),
    ).toThrow();
  });

  it("rejects missing stored identifiers", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            id: undefined,
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects missing stored ownership", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            userId: undefined,
          }),
        ),
      ),
    ).toThrow();
  });

  it.each([
    null,
    undefined,
    [],
    "invalid-document",
    123,
    {},
  ])(
    "rejects malformed document content",
    (data) => {
      expect(() =>
        readSnapshot(makeSnapshot(data)),
      ).toThrow();
    },
  );

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])(
    "rejects invalid entity version %s",
    (version) => {
      expect(() =>
        readSnapshot(
          makeSnapshot(
            makeDocument({ version }),
          ),
        ),
      ).toThrow();
    },
  );

  it("rejects an unsupported schema version", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            schemaVersion:
              GROWTH_SCHEMA_VERSION + 1,
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects inconsistent normalized titles", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            normalizedTitle: "incorrect-title",
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects invalid creation timestamps", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            createdAt: "invalid-timestamp",
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects updates preceding creation", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            updatedAt:
              "2026-12-27T12:00:00.000Z",
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects archive timestamps preceding creation", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            archivedAt:
              "2026-12-27T12:00:00.000Z",
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects archive timestamps following the last update", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            archivedAt:
              "2026-12-29T12:00:00.000Z",
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects unexpected stored fields", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(
          makeDocument({
            unexpectedField: "invalid",
          }),
        ),
      ),
    ).toThrow();
  });

  it("rejects invalid expected ownership", () => {
    expect(() =>
      readSnapshot(
        makeSnapshot(makeDocument()),
        "owner/another",
      ),
    ).toThrow();
  });

  it("does not mutate stored document data", () => {
    const document = Object.freeze(
      makeDocument(),
    );

    const before = JSON.stringify(document);

    readSnapshot(makeSnapshot(document));

    expect(JSON.stringify(document))
      .toBe(before);
  });
});
