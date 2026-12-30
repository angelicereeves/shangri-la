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
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminCollection,
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  createGrowthReadAuthorization,
  type GrowthReadScope,
} from "./growthReadScope";

const app = initializeApp(
  { projectId: "demo-growth-read-scope" },
  "growth-read-scope-tests",
);

const otherApp = initializeApp(
  { projectId: "demo-growth-read-scope" },
  "growth-read-scope-other-tests",
);

const database = getFirestore(app);
const otherDatabase = getFirestore(otherApp);

const OWNER = "owner-a";
const OTHER_OWNER = "owner-b";
const ITEM = "learning-item-a";
const OTHER_ITEM = "learning-item-b";

const DENIED =
  "Growth read is outside the authorized collaboration scope.";

afterAll(async () => {
  await Promise.all([
    deleteApp(app),
    deleteApp(otherApp),
  ]);
});

function fixture() {
  const scope: GrowthReadScope = {
    ownerUserId: OWNER,

    documents: [
      {
        collection: COLLECTIONS.GROWTH_LEARNING_ITEMS,
        documentId: ITEM,
      },
    ],

    queries: [
      {
        collection: COLLECTIONS.GROWTH_LEARNING_UNITS,
        kind: "equality",
        field: "learningItemId",
        value: ITEM,
      },
      {
        collection:
          COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
        kind: "equality",
        field: "entityId",
        value: ITEM,
      },
    ],
  };

  return createGrowthReadAuthorization(
    database,
    scope,
  );
}

function itemReference(
  owner = OWNER,
  item = ITEM,
) {
  return growthAdminDocument(
    database,
    owner,
    COLLECTIONS.GROWTH_LEARNING_ITEMS,
    item,
  );
}

function unitsCollection(owner = OWNER) {
  return growthAdminCollection(
    database,
    owner,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
  );
}

function unitsQuery(
  owner = OWNER,
  item = ITEM,
) {
  return unitsCollection(owner).where(
    "learningItemId",
    "==",
    item,
  );
}

describe("Growth collaboration read authorization", () => {
  it("allows an independently constructed authorized document", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        itemReference(),
      ),
    ).not.toThrow();
  });

  it("rejects another document in the same collection", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        itemReference(OWNER, OTHER_ITEM),
      ),
    ).toThrow(DENIED);
  });

  it("rejects another owner's document", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        itemReference(OTHER_OWNER),
      ),
    ).toThrow(DENIED);
  });

  it("rejects the same identifier in another Growth collection", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        growthAdminDocument(
          database,
          OWNER,
          COLLECTIONS.GROWTH_SKILLS,
          ITEM,
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects Journal document reads", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        database.doc(
          `users/${OWNER}/journalEntries/${ITEM}`,
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects account document reads", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        database.doc(`users/${OWNER}`),
      ),
    ).toThrow(DENIED);
  });

  it("rejects nested document paths", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        itemReference()
          .collection("private")
          .doc("record-a"),
      ),
    ).toThrow(DENIED);
  });

  it("rejects an equivalent document from another database instance", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertDocumentRead(
        growthAdminDocument(
          otherDatabase,
          OWNER,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
          ITEM,
        ),
      ),
    ).toThrow(DENIED);
  });

  it("allows an independently constructed authorized query", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery(),
      ),
    ).not.toThrow();
  });

  it("allows explicitly authorized progress history", () => {
    const authorization = fixture();

    const query = growthAdminCollection(
      database,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
    ).where("entityId", "==", ITEM);

    expect(() =>
      authorization.assertQueryRead(query),
    ).not.toThrow();
  });

  it("rejects another parent's units", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery(OWNER, OTHER_ITEM),
      ),
    ).toThrow(DENIED);
  });

  it("rejects another owner's units", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery(OTHER_OWNER),
      ),
    ).toThrow(DENIED);
  });

  it("rejects an unrestricted collection query", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsCollection(),
      ),
    ).toThrow(DENIED);
  });

  it("rejects a different query field", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsCollection().where(
          "entityId",
          "==",
          ITEM,
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects a different query operator", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsCollection().where(
          "learningItemId",
          "!=",
          ITEM,
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects additional query filters", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery().where(
          "status",
          "==",
          "completed",
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects modified query limits", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery().limit(1),
      ),
    ).toThrow(DENIED);
  });

  it("rejects modified query ordering", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery().orderBy("createdAt"),
      ),
    ).toThrow(DENIED);
  });

  it("rejects modified query offsets", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery().offset(1),
      ),
    ).toThrow(DENIED);
  });

  it("rejects modified query projections", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery().select("title"),
      ),
    ).toThrow(DENIED);
  });

  it("rejects collection group queries", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        database
          .collectionGroup(
            COLLECTIONS.GROWTH_LEARNING_UNITS,
          )
          .where("learningItemId", "==", ITEM),
      ),
    ).toThrow(DENIED);
  });

  it("rejects Journal collection queries", () => {
    const authorization = fixture();

    expect(() =>
      authorization.assertQueryRead(
        database.collection(
          `users/${OWNER}/journalEntries`,
        ),
      ),
    ).toThrow(DENIED);
  });

  it("rejects equivalent queries from another database instance", () => {
    const authorization = fixture();

    const query = growthAdminCollection(
      otherDatabase,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
    ).where("learningItemId", "==", ITEM);

    expect(() =>
      authorization.assertQueryRead(query),
    ).toThrow(DENIED);
  });

  it("supports explicitly authorized complete collection reads", () => {
    const authorization =
      createGrowthReadAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [],
          queries: [
            {
              collection: COLLECTIONS.GROWTH_SKILLS,
              kind: "collection",
            },
          ],
        },
      );

    expect(() =>
      authorization.assertQueryRead(
        growthAdminCollection(
          database,
          OWNER,
          COLLECTIONS.GROWTH_SKILLS,
        ),
      ),
    ).not.toThrow();
  });

  it("does not authorize unrelated complete collections", () => {
    const authorization =
      createGrowthReadAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [],
          queries: [
            {
              collection: COLLECTIONS.GROWTH_SKILLS,
              kind: "collection",
            },
          ],
        },
      );

    expect(() =>
      authorization.assertQueryRead(
        unitsCollection(),
      ),
    ).toThrow(DENIED);
  });

  it("denies every document and query with an empty scope", () => {
    const authorization =
      createGrowthReadAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents: [],
          queries: [],
        },
      );

    expect(() =>
      authorization.assertDocumentRead(
        itemReference(),
      ),
    ).toThrow(DENIED);

    expect(() =>
      authorization.assertQueryRead(
        unitsQuery(),
      ),
    ).toThrow(DENIED);
  });

  it("does not allow scope mutation to expand authorization", () => {
    const documents = [
      {
        collection:
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
        documentId: ITEM,
      },
    ];

    const authorization =
      createGrowthReadAuthorization(
        database,
        {
          ownerUserId: OWNER,
          documents,
          queries: [],
        },
      );

    documents.push({
      collection:
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
      documentId: OTHER_ITEM,
    });

    expect(() =>
      authorization.assertDocumentRead(
        itemReference(),
      ),
    ).not.toThrow();

    expect(() =>
      authorization.assertDocumentRead(
        itemReference(OWNER, OTHER_ITEM),
      ),
    ).toThrow(DENIED);
  });
});
