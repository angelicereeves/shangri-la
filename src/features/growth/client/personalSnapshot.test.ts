import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  assertGrowthPersonalArchiveFilter,
  buildGrowthInterestsSnapshot,
  buildGrowthDevelopmentAreasSnapshot,
  buildGrowthPersonalSnapshot,
} from "./personalSnapshot";

const USER = "personal-test-user";

const CREATED = "2026-12-17T08:00:00.000Z";
const ARCHIVED = "2026-12-17T09:00:00.000Z";
const UPDATED = "2026-12-17T10:00:00.000Z";

const EARLIER = "2026-12-17T07:59:59.999Z";
const LATER = "2026-12-17T10:00:00.001Z";

const limits = GROWTH_VALIDATION_LIMITS;

/* =========================================================
   Persisted document fixtures
========================================================= */

function document(
  id = "personal-001",
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      id,
      userId: USER,
      schemaVersion: GROWTH_SCHEMA_VERSION,
      version: 1,
      createdAt: CREATED,
      updatedAt: UPDATED,
      title: "Learn Guitar",
      normalizedTitle: "learn guitar",
      favorite: false,
      tagIds: [],
      ...changes,
    },
  };
}

function withoutField(
  field: string,
) {
  const entry = document();

  const data: Record<string, unknown> = {
    ...entry.data,
  };

  delete data[field];

  return {
    id: entry.id,
    data,
  };
}

const entityCases = [
  {
    name: "interest",
    build: buildGrowthInterestsSnapshot,
  },
  {
    name: "development area",
    build: buildGrowthDevelopmentAreasSnapshot,
  },
] as const;

/* =========================================================
   Archive filter validation
========================================================= */

describe("Personal Growth archive filters", () => {
  it.each([
    "all",
    "active",
    "archived",
  ] as const)("accepts %s", (archive) => {
    expect(() =>
      assertGrowthPersonalArchiveFilter(archive),
    ).not.toThrow();
  });

  it.each([
    "",
    "ACTIVE",
    "Archived",
    "deleted",
    "restored",
    " all",
    "all ",
    null,
    undefined,
    false,
    true,
    0,
    1,
    {},
    [],
  ])("rejects invalid archive filter %j", (archive) => {
    expect(() =>
      assertGrowthPersonalArchiveFilter(
        archive as GrowthArchiveFilter,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });
});

/* =========================================================
   Shared personal collection snapshots
========================================================= */

describe.each(entityCases)(
  "Growth $name snapshots",
  ({ build }) => {
    it("returns an empty collection", () => {
      expect(build(USER, [])).toStrictEqual([]);
    });

    it.each([
      "all",
      "active",
      "archived",
    ] as const)(
      "returns an empty collection for %s",
      (archive) => {
        expect(
          build(USER, [], archive),
        ).toStrictEqual([]);
      },
    );

    it("preserves a minimal valid document", () => {
      const entry = document();

      expect(
        build(USER, [entry]),
      ).toStrictEqual([entry.data]);
    });

    it("preserves a fully populated document", () => {
      const entry = document("personal-001", {
        description: "Develop a meaningful interest.",
        motivation: "Personal fulfillment.",
        notes: "Review weekly.",
        favorite: true,
        version: 5,
        archivedAt: ARCHIVED,
        organization: {
          kind: "subcategory",
          id: "subcategory-001",
        },
        tagIds: ["tag-002", "tag-001"],
      });

      expect(
        build(USER, [entry]),
      ).toStrictEqual([entry.data]);
    });

    /* -----------------------------------------------------
       Archive filtering
    ----------------------------------------------------- */

    const archiveCases = [
      {
        archive: "all",
        expected: ["active", "archived"],
      },
      {
        archive: "active",
        expected: ["active"],
      },
      {
        archive: "archived",
        expected: ["archived"],
      },
    ] as const;

    it.each(archiveCases)(
      "filters $archive records",
      ({ archive, expected }) => {
        const entries = [
          document("archived", {
            archivedAt: ARCHIVED,
          }),
          document("active"),
        ];

        expect(
          build(USER, entries, archive)
            .map((entity) => entity.id),
        ).toEqual(expected);
      },
    );

    it("defaults to all records", () => {
      const entries = [
        document("active"),
        document("archived", {
          archivedAt: ARCHIVED,
        }),
      ];

      expect(
        build(USER, entries),
      ).toStrictEqual(
        build(USER, entries, "all"),
      );
    });

    it.each([
      CREATED,
      ARCHIVED,
      UPDATED,
    ])(
      "recognizes archive timestamp %s",
      (archivedAt) => {
        const entry = document("archived", {
          archivedAt,
        });

        expect(
          build(USER, [entry], "active"),
        ).toStrictEqual([]);

        expect(
          build(USER, [entry], "archived"),
        ).toStrictEqual([entry.data]);
      },
    );

    it.each([
      "",
      "invalid",
      "ACTIVE",
      null,
      false,
      1,
      {},
      [],
    ])(
      "rejects invalid filters before retrieval: %j",
      (archive) => {
        expect(() =>
          build(
            USER,
            [],
            archive as GrowthArchiveFilter,
          ),
        ).toThrow(
          expect.objectContaining({
            code: "VALIDATION_FAILED",
          }),
        );
      },
    );

    /* -----------------------------------------------------
       Deterministic ordering
    ----------------------------------------------------- */

    it("sorts favorites before non-favorites", () => {
      const entries = [
        document("alpha", {
          title: "Alpha",
          normalizedTitle: "alpha",
        }),
        document("zulu", {
          title: "Zulu",
          normalizedTitle: "zulu",
          favorite: true,
        }),
      ];

      expect(
        build(USER, entries)
          .map((entity) => entity.id),
      ).toEqual(["zulu", "alpha"]);
    });

    it.each([true, false])(
      "sorts normalized titles within favorite group %s",
      (favorite) => {
        const entries = [
          document("zulu", {
            title: "Zulu",
            normalizedTitle: "zulu",
            favorite,
          }),
          document("alpha", {
            title: "Alpha",
            normalizedTitle: "alpha",
            favorite,
          }),
          document("bravo", {
            title: "Bravo",
            normalizedTitle: "bravo",
            favorite,
          }),
        ];

        expect(
          build(USER, entries)
            .map((entity) => entity.id),
        ).toEqual(["alpha", "bravo", "zulu"]);
      },
    );

    it.each([true, false])(
      "breaks title ties by identifier for favorite %s",
      (favorite) => {
        const entries = [
          document("entity-c", { favorite }),
          document("entity-a", { favorite }),
          document("entity-b", { favorite }),
        ];

        expect(
          build(USER, entries)
            .map((entity) => entity.id),
        ).toEqual([
          "entity-a",
          "entity-b",
          "entity-c",
        ]);
      },
    );

    it("orders equivalent normalized titles by ID", () => {
      const entries = [
        document("entity-b", {
          title: "LEARN GUITAR",
        }),
        document("entity-a", {
          title: "Learn Guitar",
        }),
      ];

      expect(
        build(USER, entries)
          .map((entity) => entity.id),
      ).toEqual(["entity-a", "entity-b"]);
    });

    it("produces identical ordering for input permutations", () => {
      const entries = [
        document("entity-c"),
        document("entity-a", {
          favorite: true,
        }),
        document("entity-b"),
      ];

      const permutations = [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
      ];

      const expected = build(USER, entries);

      for (const permutation of permutations) {
        expect(
          build(
            USER,
            permutation.map(
              (index) => entries[index],
            ),
          ),
        ).toStrictEqual(expected);
      }
    });

    it.each([
      "active",
      "archived",
    ] as const)(
      "preserves deterministic ordering after %s filtering",
      (archive) => {
        const archiveFields =
          archive === "archived"
            ? { archivedAt: ARCHIVED }
            : {};

        const entries = [
          document("entity-c", archiveFields),
          document("entity-b", archiveFields),
          document("entity-a", {
            ...archiveFields,
            favorite: true,
          }),
          document(
            "excluded",
            archive === "active"
              ? { archivedAt: ARCHIVED }
              : {},
          ),
        ];

        expect(
          build(USER, entries, archive)
            .map((entity) => entity.id),
        ).toEqual([
          "entity-a",
          "entity-b",
          "entity-c",
        ]);
      },
    );

    /* -----------------------------------------------------
       Document identity and ownership
    ----------------------------------------------------- */

    it("rejects mismatched document identity", () => {
      expect(() =>
        build(USER, [
          document("actual-id", {
            id: "different-id",
          }),
        ]),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });

    it("rejects foreign ownership", () => {
      expect(() =>
        build(USER, [
          document("foreign", {
            userId: "another-user",
          }),
        ]),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });

    it.each([
      "",
      " ",
      "invalid/id",
      ".",
      "..",
      "__reserved__",
    ])(
      "rejects invalid document identifier %j",
      (id) => {
        expect(() =>
          build(USER, [document(id)]),
        ).toThrow();
      },
    );

    it.each([
      "",
      " ",
      "invalid/id",
      ".",
      "..",
    ])(
      "rejects invalid owner expectation %j",
      (userId) => {
        expect(() =>
          build(userId, [
            document("personal-001", { userId }),
          ]),
        ).toThrow();
      },
    );

    it("rejects duplicate document identifiers", () => {
      expect(() =>
        build(USER, [
          document("duplicate"),
          document("duplicate"),
        ]),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    });

    it("rejects duplicate IDs with different content", () => {
      expect(() =>
        build(USER, [
          document("duplicate"),
          document("duplicate", {
            favorite: true,
            version: 2,
          }),
        ]),
      ).toThrow();
    });

    /* -----------------------------------------------------
       Required persisted fields
    ----------------------------------------------------- */

    it.each([
      "id",
      "userId",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
      "title",
      "normalizedTitle",
      "favorite",
      "tagIds",
    ])(
      "rejects missing required field %s",
      (field) => {
        expect(() =>
          build(USER, [withoutField(field)]),
        ).toThrow();
      },
    );

    /* -----------------------------------------------------
       Persisted schema integrity
    ----------------------------------------------------- */

    it.each([
      { schemaVersion: 0 },
      { schemaVersion: GROWTH_SCHEMA_VERSION + 1 },
      { version: 0 },
      { version: -1 },
      { version: 1.5 },
      { version: "1" },
      { version: limits.maximumVersion + 1 },
      { favorite: null },
      { favorite: "true" },
      { favorite: 1 },
      { title: "" },
      { title: " " },
      { title: null },
      { title: "a".repeat(limits.titleLength + 1) },
      { normalizedTitle: "" },
      { normalizedTitle: "incorrect" },
      { normalizedTitle: "LEARN GUITAR" },
      { normalizedTitle: null },
      { description: null },
      { motivation: 123 },
      { notes: [] },
      { unexpectedField: true },
      { status: "active" },
      { progress: 50 },
      { progressBasisPoints: 5000 },
      { deletedAt: UPDATED },
      { operationId: "operation-001" },
    ])(
      "rejects malformed persisted fields %j",
      (changes) => {
        expect(() =>
          build(USER, [
            document("personal-001", changes),
          ]),
        ).toThrow();
      },
    );

    it.each([
      null,
      undefined,
      "",
      1,
      true,
      [],
      {},
    ])(
      "rejects malformed document data %j",
      (data) => {
        expect(() =>
          build(USER, [{
            id: "personal-001",
            data,
          }]),
        ).toThrow();
      },
    );

    /* -----------------------------------------------------
       Timestamp integrity
    ----------------------------------------------------- */

    it.each([
      { createdAt: "invalid" },
      { updatedAt: "invalid" },
      { updatedAt: EARLIER },
      { archivedAt: EARLIER },
      { archivedAt: LATER },
      { archivedAt: null },
      { archivedAt: "invalid" },
      { createdAt: "2026-12-17T08:00:00Z" },
      { updatedAt: "2026-12-17T11:00:00.000+01:00" },
      { archivedAt: "2026-02-30T09:00:00.000Z" },
    ])(
      "rejects invalid timestamp metadata %j",
      (changes) => {
        expect(() =>
          build(USER, [
            document("personal-001", changes),
          ]),
        ).toThrow();
      },
    );

    it("accepts equal creation and update timestamps", () => {
      const entry = document("personal-001", {
        updatedAt: CREATED,
      });

      expect(
        build(USER, [entry]),
      ).toStrictEqual([entry.data]);
    });

    /* -----------------------------------------------------
       Organization and tag associations
    ----------------------------------------------------- */

    it.each([
      "domain",
      "category",
      "subcategory",
    ] as const)(
      "preserves %s references without resolving availability",
      (kind) => {
        const entry = document("personal-001", {
          organization: {
            kind,
            id: "unresolved-organization",
          },
          tagIds: [
            "unresolved-tag-b",
            "unresolved-tag-a",
          ],
        });

        expect(
          build(USER, [entry], "active"),
        ).toStrictEqual([entry.data]);
      },
    );

    it("preserves associations on archived records", () => {
      const entry = document("archived", {
        archivedAt: ARCHIVED,
        organization: {
          kind: "domain",
          id: "domain-001",
        },
        tagIds: ["tag-001"],
      });

      expect(
        build(USER, [entry], "archived"),
      ).toStrictEqual([entry.data]);
    });

    it.each([
      { organization: null },
      { organization: {} },
      { organization: { kind: "folder", id: "folder-1" } },
      { organization: { kind: "domain" } },
      { organization: { kind: "domain", id: "" } },
      { organization: { kind: "domain", id: "invalid/id" } },
      {
        organization: {
          kind: "domain",
          id: "domain-1",
          userId: "another-user",
        },
      },
      { tagIds: ["duplicate", "duplicate"] },
      { tagIds: [""] },
      { tagIds: ["invalid/id"] },
      { tagIds: [null] },
      { tagIds: "tag-001" },
      { tagIds: null },
    ])(
      "rejects malformed associations %j",
      (changes) => {
        expect(() =>
          build(USER, [
            document("personal-001", changes),
          ]),
        ).toThrow();
      },
    );

    it("accepts maximum tag capacity", () => {
      const entry = document("personal-001", {
        tagIds: Array.from(
          { length: limits.tagCount },
          (_, index) => `tag-${index}`,
        ),
      });

      expect(
        build(USER, [entry]),
      ).toStrictEqual([entry.data]);
    });

    it("rejects excessive tag capacity", () => {
      expect(() =>
        build(USER, [
          document("personal-001", {
            tagIds: Array.from(
              { length: limits.tagCount + 1 },
              (_, index) => `tag-${index}`,
            ),
          }),
        ]),
      ).toThrow();
    });

    /* -----------------------------------------------------
       Validation before filtering
    ----------------------------------------------------- */

    const corruptionCases = [
      { userId: "another-user" },
      { id: "different-id" },
      { normalizedTitle: "incorrect" },
      { version: 0 },
      { unexpectedField: true },
      { tagIds: ["duplicate", "duplicate"] },
    ];

    it.each(corruptionCases)(
      "rejects corrupt archived records during active retrieval: %j",
      (changes) => {
        expect(() =>
          build(
            USER,
            [
              document("active"),
              document("archived", {
                archivedAt: ARCHIVED,
                ...changes,
              }),
            ],
            "active",
          ),
        ).toThrow();
      },
    );

    it.each(corruptionCases)(
      "rejects corrupt active records during archived retrieval: %j",
      (changes) => {
        expect(() =>
          build(
            USER,
            [
              document("archived", {
                archivedAt: ARCHIVED,
              }),
              document("active", changes),
            ],
            "archived",
          ),
        ).toThrow();
      },
    );

    it.each([
      "all",
      "active",
      "archived",
    ] as const)(
      "rejects duplicate IDs before %s filtering",
      (archive) => {
        expect(() =>
          build(
            USER,
            [
              document("duplicate"),
              document("duplicate", {
                archivedAt: ARCHIVED,
              }),
            ],
            archive,
          ),
        ).toThrow();
      },
    );

    /* -----------------------------------------------------
       Input immutability
    ----------------------------------------------------- */

    it("does not mutate source documents or arrays", () => {
      const organization = Object.freeze({
        kind: "domain",
        id: "domain-001",
      });

      const tagIds = Object.freeze([
        "tag-b",
        "tag-a",
      ]);

      const first = document("entity-b", {
        organization,
        tagIds,
      });

      const second = document("entity-a", {
        favorite: true,
      });

      Object.freeze(first.data);
      Object.freeze(second.data);
      Object.freeze(first);
      Object.freeze(second);

      const entries = Object.freeze([
        first,
        second,
      ]);

      const original = structuredClone(entries);

      expect(
        build(USER, entries)
          .map((entity) => entity.id),
      ).toEqual(["entity-a", "entity-b"]);

      expect(entries).toStrictEqual(original);
    });

    it("returns independent result arrays", () => {
      const entries = [
        document("entity-a"),
        document("entity-b"),
      ];

      const first = build(USER, entries);
      const second = build(USER, entries);

      expect(first).not.toBe(second);

      first.reverse();

      expect(
        second.map((entity) => entity.id),
      ).toEqual(["entity-a", "entity-b"]);

      expect(
        entries.map((entry) => entry.id),
      ).toEqual(["entity-a", "entity-b"]);
    });
  },
);

/* =========================================================
   Interest-specific snapshot contracts
========================================================= */

describe("Interest-specific snapshot validation", () => {
  it.each([
    "Improve confidence",
    "",
    null,
    123,
    {},
  ])(
    "rejects development-specific desiredOutcome %j",
    (desiredOutcome) => {
      expect(() =>
        buildGrowthInterestsSnapshot(USER, [
          document("interest-001", {
            desiredOutcome,
          }),
        ]),
      ).toThrow();
    },
  );
});

/* =========================================================
   Development area-specific snapshot contracts
========================================================= */

describe("Development area-specific snapshot validation", () => {
  it.each([
    "",
    "Communicate clearly and confidently.",
    "a".repeat(limits.descriptionLength),
  ])(
    "preserves valid desired outcomes",
    (desiredOutcome) => {
      const entry = document("area-001", {
        desiredOutcome,
      });

      expect(
        buildGrowthDevelopmentAreasSnapshot(
          USER,
          [entry],
        ),
      ).toStrictEqual([entry.data]);
    },
  );

  it("accepts an omitted desired outcome", () => {
    const entry = document("area-001");

    expect(
      buildGrowthDevelopmentAreasSnapshot(
        USER,
        [entry],
      ),
    ).toStrictEqual([entry.data]);
  });

  it.each([
    null,
    123,
    true,
    [],
    {},
    "a".repeat(limits.descriptionLength + 1),
  ])(
    "rejects invalid desired outcome %j",
    (desiredOutcome) => {
      expect(() =>
        buildGrowthDevelopmentAreasSnapshot(
          USER,
          [
            document("area-001", {
              desiredOutcome,
            }),
          ],
        ),
      ).toThrow();
    },
  );
});

/* =========================================================
   Combined personal workspace snapshots
========================================================= */

describe("Combined Personal Growth snapshots", () => {
  it("returns an empty workspace", () => {
    expect(
      buildGrowthPersonalSnapshot(USER, {
        interests: [],
        developmentAreas: [],
      }),
    ).toStrictEqual({
      interests: [],
      developmentAreas: [],
    });
  });

  it("returns an interests-only workspace", () => {
    const interest = document("interest-001");

    expect(
      buildGrowthPersonalSnapshot(USER, {
        interests: [interest],
        developmentAreas: [],
      }),
    ).toStrictEqual({
      interests: [interest.data],
      developmentAreas: [],
    });
  });

  it("returns a development-areas-only workspace", () => {
    const area = document("area-001", {
      desiredOutcome: "Improve communication.",
    });

    expect(
      buildGrowthPersonalSnapshot(USER, {
        interests: [],
        developmentAreas: [area],
      }),
    ).toStrictEqual({
      interests: [],
      developmentAreas: [area.data],
    });
  });

  it("allows identical IDs across separate collections", () => {
    const interest = document("shared-id");

    const area = document("shared-id", {
      desiredOutcome: "Improve confidence.",
    });

    expect(
      buildGrowthPersonalSnapshot(USER, {
        interests: [interest],
        developmentAreas: [area],
      }),
    ).toStrictEqual({
      interests: [interest.data],
      developmentAreas: [area.data],
    });
  });

  it.each([
    "all",
    "active",
    "archived",
  ] as const)(
    "applies %s filtering independently to both collections",
    (archive) => {
      const interests = [
        document("interest-active"),
        document("interest-archived", {
          archivedAt: ARCHIVED,
        }),
      ];

      const developmentAreas = [
        document("area-active"),
        document("area-archived", {
          archivedAt: ARCHIVED,
        }),
      ];

      expect(
        buildGrowthPersonalSnapshot(
          USER,
          {
            interests,
            developmentAreas,
          },
          archive,
        ),
      ).toStrictEqual({
        interests: buildGrowthInterestsSnapshot(
          USER,
          interests,
          archive,
        ),
        developmentAreas:
          buildGrowthDevelopmentAreasSnapshot(
            USER,
            developmentAreas,
            archive,
          ),
      });
    },
  );

  it("sorts both collections independently", () => {
    const result = buildGrowthPersonalSnapshot(
      USER,
      {
        interests: [
          document("interest-b"),
          document("interest-a"),
        ],
        developmentAreas: [
          document("area-b"),
          document("area-a"),
        ],
      },
    );

    expect(
      result.interests.map((entity) => entity.id),
    ).toEqual(["interest-a", "interest-b"]);

    expect(
      result.developmentAreas.map((entity) => entity.id),
    ).toEqual(["area-a", "area-b"]);
  });

  it.each([
    "interests",
    "developmentAreas",
  ] as const)(
    "rejects corruption in %s without returning a partial workspace",
    (collection) => {
      const documents = {
        interests: [document("interest-001")],
        developmentAreas: [document("area-001")],
      };

      documents[collection].push(
        document("corrupt", {
          userId: "another-user",
        }),
      );

      expect(() =>
        buildGrowthPersonalSnapshot(
          USER,
          documents,
        ),
      ).toThrow();
    },
  );

  it.each([
    "interests",
    "developmentAreas",
  ] as const)(
    "rejects duplicate identifiers within %s",
    (collection) => {
      const documents = {
        interests: [document("interest-001")],
        developmentAreas: [document("area-001")],
      };

      documents[collection].push(
        documents[collection][0],
      );

      expect(() =>
        buildGrowthPersonalSnapshot(
          USER,
          documents,
        ),
      ).toThrow();
    },
  );

  it("rejects development-only fields in the interests collection", () => {
    expect(() =>
      buildGrowthPersonalSnapshot(USER, {
        interests: [
          document("interest-001", {
            desiredOutcome: "Invalid interest field.",
          }),
        ],
        developmentAreas: [],
      }),
    ).toThrow();
  });

  it.each([
    "",
    "invalid",
    "ACTIVE",
    null,
    1,
    {},
  ])(
    "rejects invalid workspace archive filter %j",
    (archive) => {
      expect(() =>
        buildGrowthPersonalSnapshot(
          USER,
          {
            interests: [],
            developmentAreas: [],
          },
          archive as GrowthArchiveFilter,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "VALIDATION_FAILED",
        }),
      );
    },
  );

  it("defaults to all records in both collections", () => {
    const documents = {
      interests: [
        document("interest-active"),
        document("interest-archived", {
          archivedAt: ARCHIVED,
        }),
      ],
      developmentAreas: [
        document("area-active"),
        document("area-archived", {
          archivedAt: ARCHIVED,
        }),
      ],
    };

    expect(
      buildGrowthPersonalSnapshot(USER, documents),
    ).toStrictEqual(
      buildGrowthPersonalSnapshot(
        USER,
        documents,
        "all",
      ),
    );
  });

  it("does not mutate the combined input", () => {
    const documents = {
      interests: [
        document("interest-b"),
        document("interest-a"),
      ],
      developmentAreas: [
        document("area-b"),
        document("area-a"),
      ],
    };

    const original = structuredClone(documents);

    Object.freeze(documents.interests);
    Object.freeze(documents.developmentAreas);
    Object.freeze(documents);

    buildGrowthPersonalSnapshot(USER, documents);

    expect(documents).toStrictEqual(original);
  });
});
