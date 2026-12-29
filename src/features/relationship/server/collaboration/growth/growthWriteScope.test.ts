import {
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  initializeApp,
  deleteApp,
} from "firebase-admin/app";

import {
  getFirestore,
  type DocumentReference,
  type Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  createGrowthWriteAuthorization,
  type GrowthDocumentWritePermission,
} from "./growthWriteScope";

import {
  createGrowthTransactionStaging,
} from "./growthTransactionStaging";

import type {
  GrowthStagedWrite,
  GrowthStagedWriteKind,
} from "./growthWriteBuffer";

const app = initializeApp(
  { projectId: "demo-growth-write-scope" },
  "growth-write-scope-tests",
);

const otherApp = initializeApp(
  { projectId: "demo-growth-write-scope" },
  "growth-write-scope-other-tests",
);

const database = getFirestore(app);
const otherDatabase = getFirestore(otherApp);

const OWNER = "owner-a";
const SKILL = "skill-a";

const DENIED =
  "Growth write is outside the authorized collaboration scope.";

afterAll(async () => {
  await Promise.all([
    deleteApp(app),
    deleteApp(otherApp),
  ]);
});

function skillReference(
  owner = OWNER,
  id = SKILL,
) {
  return growthAdminDocument(
    database,
    owner,
    COLLECTIONS.GROWTH_SKILLS,
    id,
  );
}

function write(
  reference = skillReference(),
  kind: GrowthStagedWriteKind = "set",
): GrowthStagedWrite {
  return {
    reference,
    kind,
    data: {
      id: reference.id,
      title: "Updated skill",
      version: 2,
    },
  };
}

function fixture() {
  return createGrowthWriteAuthorization(
    database,
    {
      ownerUserId: OWNER,
      documents: [
        {
          collection: COLLECTIONS.GROWTH_SKILLS,
          documentId: SKILL,
          kind: "set",
        },
      ],
    },
  );
}

describe("Growth collaboration write authorization", () => {
  it("allows an independently constructed authorized reference", () => {
    const authorize = fixture();

    expect(() =>
      authorize(write()),
    ).not.toThrow();
  });

  it("rejects creation when only replacement is authorized", () => {
    const authorize = fixture();

    expect(() =>
      authorize(write(skillReference(), "create")),
    ).toThrow(DENIED);
  });

  it("rejects another Skill in the same collection", () => {
    const authorize = fixture();

    expect(() =>
      authorize(
        write(skillReference(OWNER, "skill-b")),
      ),
    ).toThrow(DENIED);
  });

  it("rejects another owner's Skill", () => {
    const authorize = fixture();

    expect(() =>
      authorize(
        write(skillReference("owner-b")),
      ),
    ).toThrow(DENIED);
  });

  it.each([
    COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    COLLECTIONS.GROWTH_LEARNING_ITEMS,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
    COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
    COLLECTIONS.GROWTH_PATHS,
    COLLECTIONS.GROWTH_PATH_STEPS,
    COLLECTIONS.GROWTH_PATH_EVENTS,
    COLLECTIONS.GROWTH_INTERESTS,
    COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
    COLLECTIONS.GROWTH_CAREER_ROLES,
    COLLECTIONS.GROWTH_CAREER_HISTORY,
    COLLECTIONS.GROWTH_DOMAINS,
    COLLECTIONS.GROWTH_CATEGORIES,
    COLLECTIONS.GROWTH_TAGS,
    COLLECTIONS.GROWTH_METADATA,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    COLLECTIONS.GROWTH_RECORD_REVISIONS,
  ])(
    "rejects unauthorized writes to %s",
    (collection) => {
      const authorize = fixture();

      const reference = growthAdminDocument(
        database,
        OWNER,
        collection,
        SKILL,
      );

      expect(() =>
        authorize(write(reference)),
      ).toThrow(DENIED);
    },
  );

  it("rejects Journal writes", () => {
    const authorize = fixture();

    expect(() =>
      authorize(
        write(
          database.doc(
            `users/${OWNER}/journalEntries/${SKILL}`,
          ),
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects account document writes", () => {
    const authorize = fixture();

    expect(() =>
      authorize(
        write(database.doc(`users/${OWNER}`)),
      ),
    ).toThrow(DENIED);
  });

  it("rejects nested document writes", () => {
    const authorize = fixture();

    expect(() =>
      authorize(
        write(
          skillReference()
            .collection("private")
            .doc("record-a"),
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects equivalent references from another database", () => {
    const authorize = fixture();

    const reference = growthAdminDocument(
      otherDatabase,
      OWNER,
      COLLECTIONS.GROWTH_SKILLS,
      SKILL,
    );

    expect(() =>
      authorize(write(reference)),
    ).toThrow(DENIED);
  });

  it("rejects forged document references", () => {
    const authorize = fixture();

    const reference = {
      id: SKILL,
      path: skillReference().path,
      firestore: database,
    } as unknown as DocumentReference;

    expect(() =>
      authorize(write(reference)),
    ).toThrow(DENIED);
  });

  it("rejects unsupported write kinds", () => {
    const authorize = fixture();

    const invalid = {
      ...write(),
      kind: "delete",
    } as unknown as GrowthStagedWrite;

    expect(() =>
      authorize(invalid),
    ).toThrow(DENIED);
  });

  it("rejects unsupported permission kinds", () => {
    const permission = {
      collection: COLLECTIONS.GROWTH_SKILLS,
      documentId: SKILL,
      kind: "delete",
    } as unknown as GrowthDocumentWritePermission;

    expect(() =>
      createGrowthWriteAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [permission],
        },
      ),
    ).toThrow(DENIED);
  });

  it("rejects non-Growth collections during scope construction", () => {
    const permission = {
      collection: "journalEntries",
      documentId: SKILL,
      kind: "set",
    } as unknown as GrowthDocumentWritePermission;

    expect(() =>
      createGrowthWriteAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [permission],
        },
      ),
    ).toThrow();
  });

  it("denies every write with an empty scope", () => {
    const authorize =
      createGrowthWriteAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [],
        },
      );

    expect(() =>
      authorize(write()),
    ).toThrow(DENIED);
  });

  it("allows explicitly authorized creation", () => {
    const authorize =
      createGrowthWriteAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [
            {
              collection:
                COLLECTIONS.GROWTH_SKILLS,
              documentId: SKILL,
              kind: "create",
            },
          ],
        },
      );

    expect(() =>
      authorize(
        write(skillReference(), "create"),
      ),
    ).not.toThrow();

    expect(() =>
      authorize(write()),
    ).toThrow(DENIED);
  });

  it("supports exact multi-document permissions", () => {
    const authorize =
      createGrowthWriteAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [
            {
              collection:
                COLLECTIONS.GROWTH_LEARNING_ITEMS,
              documentId: "item-a",
              kind: "set",
            },
            {
              collection:
                COLLECTIONS.GROWTH_LEARNING_UNITS,
              documentId: "unit-a",
              kind: "set",
            },
            {
              collection:
                COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
              documentId: "event-a",
              kind: "create",
            },
          ],
        },
      );

    const parent = growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      "item-a",
    );

    const child = growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
      "unit-a",
    );

    const event = growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
      "event-a",
    );

    expect(() =>
      authorize(write(parent)),
    ).not.toThrow();

    expect(() =>
      authorize(write(child)),
    ).not.toThrow();

    expect(() =>
      authorize(write(event, "create")),
    ).not.toThrow();

    expect(() =>
      authorize(write(event, "set")),
    ).toThrow(DENIED);

    expect(() =>
      authorize(
        write(
          growthAdminDocument(
            database,
            OWNER,
            COLLECTIONS.GROWTH_LEARNING_UNITS,
            "unit-b",
          ),
        ),
      ),
    ).toThrow(DENIED);
  });

  it("does not allow scope mutation to expand permissions", () => {
    const documents: GrowthDocumentWritePermission[] = [
      {
        collection: COLLECTIONS.GROWTH_SKILLS,
        documentId: SKILL,
        kind: "set",
      },
    ];

    const authorize =
      createGrowthWriteAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents,
        },
      );

    documents.push({
      collection: COLLECTIONS.GROWTH_SKILLS,
      documentId: "skill-b",
      kind: "set",
    });

    expect(() =>
      authorize(write()),
    ).not.toThrow();

    expect(() =>
      authorize(
        write(skillReference(OWNER, "skill-b")),
      ),
    ).toThrow(DENIED);
  });

  it("captures permissions independently of later object mutation", () => {
    const permission = {
      collection: COLLECTIONS.GROWTH_SKILLS,
      documentId: SKILL,
      kind: "set" as const,
    };

    const authorize =
      createGrowthWriteAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [permission],
        },
      );

    permission.documentId = "skill-b";

    expect(() =>
      authorize(write()),
    ).not.toThrow();

    expect(() =>
      authorize(
        write(skillReference(OWNER, "skill-b")),
      ),
    ).toThrow(DENIED);
  });
});

describe("Growth write scope with transaction staging", () => {
  function stagingFixture() {
    const native = {
      get: vi.fn(),
      create: vi.fn(),
      set: vi.fn(),
      delete: vi.fn(),
    };

    const transaction =
      native as unknown as Transaction;

    const staging =
      createGrowthTransactionStaging({
        database,
        transaction,
        authorizeWrite: fixture(),
        readScope: {
          ownerUserId: OWNER,
          documents: [
            {
              collection:
                COLLECTIONS.GROWTH_SKILLS,
              documentId: SKILL,
            },
          ],
          queries: [],
        },
      });

    return {
      native,
      transaction,
      staging,
    };
  }

  it("applies an authorized staged replacement", () => {
    const f = stagingFixture();

    const reference = skillReference();

    f.staging.transaction.set(reference, {
      title: "Updated skill",
    });

    expect(f.native.set).not.toHaveBeenCalled();

    f.staging.prepare().apply(f.transaction);

    expect(f.native.set)
      .toHaveBeenCalledExactlyOnceWith(
        reference,
        { title: "Updated skill" },
      );
  });

  it("discards all staged writes after a scope violation", () => {
    const f = stagingFixture();

    f.staging.transaction.set(
      skillReference(),
      { title: "Allowed update" },
    );

    expect(() =>
      f.staging.transaction.set(
        skillReference(OWNER, "skill-b"),
        { title: "Unauthorized update" },
      ),
    ).toThrow(DENIED);

    expect(() =>
      f.staging.prepare(),
    ).toThrow();

    expect(f.native.set).not.toHaveBeenCalled();
    expect(f.native.create).not.toHaveBeenCalled();
  });

  it("rejects unauthorized creation before native writes", () => {
    const f = stagingFixture();

    expect(() =>
      f.staging.transaction.create(
        skillReference(),
        { title: "Unauthorized creation" },
      ),
    ).toThrow(DENIED);

    expect(() =>
      f.staging.prepare(),
    ).toThrow();

    expect(f.native.create).not.toHaveBeenCalled();
  });

  it("cannot recover a discarded operation by staging an authorized write", () => {
    const f = stagingFixture();

    expect(() =>
      f.staging.transaction.set(
        skillReference("owner-b"),
        { title: "Unauthorized update" },
      ),
    ).toThrow(DENIED);

    expect(() =>
      f.staging.transaction.set(
        skillReference(),
        { title: "Allowed update" },
      ),
    ).toThrow();

    expect(() =>
      f.staging.prepare(),
    ).toThrow();

    expect(f.native.set).not.toHaveBeenCalled();
  });
});
