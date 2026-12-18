import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  DocumentReference,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import {
  COLLECTIONS,
} from "@/config/database";

import {
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  assertGrowthPathReferenceIdentity,
  assertGrowthPathStepReferenceIdentity,
} from "./pathMutationReferences";

/* =========================================================
   Reference identity fixtures
========================================================= */

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";

const EXPECTATION = Object.freeze({
  userId: USER_ID,
  entityId: ENTITY_ID,
});

const validators = [
  {
    name: "development path",
    collection: COLLECTIONS.GROWTH_PATHS,
    otherCollection: COLLECTIONS.GROWTH_PATH_STEPS,
    validate: assertGrowthPathReferenceIdentity,
  },
  {
    name: "development path step",
    collection: COLLECTIONS.GROWTH_PATH_STEPS,
    otherCollection: COLLECTIONS.GROWTH_PATHS,
    validate: assertGrowthPathStepReferenceIdentity,
  },
] as const;

function reference(
  id: unknown,
  path: unknown,
): DocumentReference {
  return {
    id,
    path,
  } as DocumentReference;
}

function expectIntegrityError(
  operation: () => unknown,
): void {
  expect(operation).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }),
  );
}

/* =========================================================
   Canonical reference acceptance
========================================================= */

describe.each(validators)(
  "$name canonical reference identity",
  ({ collection, validate }) => {
    it.each([
      ["user-1", "entity-1"],
      ["user-2", "entity-2"],
      ["user_123", "entity_456"],
      ["UserABC", "EntityABC"],
      ["user-123", "entity-456"],
      ["a", "b"],
      ["user-1", "a".repeat(150)],
    ])(
      "accepts owner %s and entity %s",
      (userId, entityId) => {
        const path = growthDocumentPathString(
          userId,
          collection,
          entityId,
        );

        expect(() =>
          validate(
            reference(entityId, path),
            {
              userId,
              entityId,
            },
          ),
        ).not.toThrow();
      },
    );

    it("accepts frozen reference fixtures", () => {
      const path = growthDocumentPathString(
        USER_ID,
        collection,
        ENTITY_ID,
      );

      const documentReference = Object.freeze(
        reference(ENTITY_ID, path),
      );

      expect(() =>
        validate(
          documentReference,
          EXPECTATION,
        ),
      ).not.toThrow();
    });

    it("does not mutate the reference or expectation", () => {
      const path = growthDocumentPathString(
        USER_ID,
        collection,
        ENTITY_ID,
      );

      const documentReference =
        reference(ENTITY_ID, path);

      const originalReference =
        structuredClone(documentReference);

      const originalExpectation =
        structuredClone(EXPECTATION);

      validate(
        documentReference,
        EXPECTATION,
      );

      expect(documentReference)
        .toStrictEqual(originalReference);

      expect(EXPECTATION)
        .toStrictEqual(originalExpectation);
    });

    it("produces deterministic repeated validation", () => {
      const path = growthDocumentPathString(
        USER_ID,
        collection,
        ENTITY_ID,
      );

      const documentReference =
        reference(ENTITY_ID, path);

      for (let index = 0; index < 20; index++) {
        expect(() =>
          validate(
            documentReference,
            EXPECTATION,
          ),
        ).not.toThrow();
      }
    });
  },
);

/* =========================================================
   Reference ownership isolation
========================================================= */

describe.each(validators)(
  "$name reference ownership isolation",
  ({ collection, validate }) => {
    it.each([
      "user-2",
      "another-user",
      "User-1",
      "user-10",
      "user_1",
    ])(
      "rejects a reference belonging to %s",
      (otherUserId) => {
        const path = growthDocumentPathString(
          otherUserId,
          collection,
          ENTITY_ID,
        );

        expectIntegrityError(() =>
          validate(
            reference(ENTITY_ID, path),
            EXPECTATION,
          ),
        );
      },
    );

    it("rejects a mismatched expected owner", () => {
      const path = growthDocumentPathString(
        USER_ID,
        collection,
        ENTITY_ID,
      );

      expectIntegrityError(() =>
        validate(
          reference(ENTITY_ID, path),
          {
            ...EXPECTATION,
            userId: "another-user",
          },
        ),
      );
    });
  },
);

/* =========================================================
   Collection identity isolation
========================================================= */

describe.each(validators)(
  "$name collection identity isolation",
  ({ otherCollection, validate }) => {
    it("rejects the other development path collection", () => {
      const path = growthDocumentPathString(
        USER_ID,
        otherCollection,
        ENTITY_ID,
      );

      expectIntegrityError(() =>
        validate(
          reference(ENTITY_ID, path),
          EXPECTATION,
        ),
      );
    });

    it.each([
      "unrelated",
      "growthUnknown",
      "GrowthPaths",
      "GrowthPathSteps",
    ])(
      "rejects unexpected collection %s",
      (collection) => {
        const path = [
          COLLECTIONS.USERS,
          USER_ID,
          collection,
          ENTITY_ID,
        ].join("/");

        expectIntegrityError(() =>
          validate(
            reference(ENTITY_ID, path),
            EXPECTATION,
          ),
        );
      },
    );
  },
);

/* =========================================================
   Document identifier isolation
========================================================= */

describe.each(validators)(
  "$name document identifier isolation",
  ({ collection, validate }) => {
    it.each([
      "entity-2",
      "Entity-1",
      "entity-10",
      "another-entity",
    ])(
      "rejects mismatched reference ID %s",
      (otherId) => {
        const path = growthDocumentPathString(
          USER_ID,
          collection,
          ENTITY_ID,
        );

        expectIntegrityError(() =>
          validate(
            reference(otherId, path),
            EXPECTATION,
          ),
        );
      },
    );

    it.each([
      "entity-2",
      "Entity-1",
      "entity-10",
      "another-entity",
    ])(
      "rejects mismatched path document ID %s",
      (otherId) => {
        const path = growthDocumentPathString(
          USER_ID,
          collection,
          otherId,
        );

        expectIntegrityError(() =>
          validate(
            reference(ENTITY_ID, path),
            EXPECTATION,
          ),
        );
      },
    );

    it("rejects a different expected entity", () => {
      const path = growthDocumentPathString(
        USER_ID,
        collection,
        ENTITY_ID,
      );

      expectIntegrityError(() =>
        validate(
          reference(ENTITY_ID, path),
          {
            ...EXPECTATION,
            entityId: "entity-2",
          },
        ),
      );
    });
  },
);

/* =========================================================
   Malformed reference paths
========================================================= */

describe.each(validators)(
  "$name malformed reference paths",
  ({ collection, validate }) => {
    const canonicalPath = growthDocumentPathString(
      USER_ID,
      collection,
      ENTITY_ID,
    );

    it.each([
      "",
      `/${canonicalPath}`,
      `${canonicalPath}/`,
      `${canonicalPath}/nested`,
      `${canonicalPath}/nested/document`,
      `prefix/${canonicalPath}`,
      `${canonicalPath} `,
      ` ${canonicalPath}`,
      canonicalPath.replaceAll("/", "//"),
      canonicalPath.replaceAll("/", "\\"),
      canonicalPath.replaceAll("/", "%2F"),
      `${COLLECTIONS.USERS}/${USER_ID}`,
      `${COLLECTIONS.USERS}/${USER_ID}/${collection}`,
      `${collection}/${ENTITY_ID}`,
      ENTITY_ID,
    ])(
      "rejects malformed path %j",
      (path) => {
        expectIntegrityError(() =>
          validate(
            reference(ENTITY_ID, path),
            EXPECTATION,
          ),
        );
      },
    );
  },
);

/* =========================================================
   Invalid reference objects and properties
========================================================= */

describe.each(validators)(
  "$name invalid reference objects",
  ({ collection, validate }) => {
    const canonicalPath = growthDocumentPathString(
      USER_ID,
      collection,
      ENTITY_ID,
    );

    it.each([
      undefined,
      null,
      "",
      1,
      true,
      [],
      {},
      () => null,
    ])(
      "rejects invalid reference %j",
      (value) => {
        expectIntegrityError(() =>
          validate(
            value as DocumentReference,
            EXPECTATION,
          ),
        );
      },
    );

    it.each([
      undefined,
      null,
      1,
      true,
      {},
      [],
      "",
    ])(
      "rejects invalid reference ID %j",
      (id) => {
        expectIntegrityError(() =>
          validate(
            reference(id, canonicalPath),
            EXPECTATION,
          ),
        );
      },
    );

    it.each([
      undefined,
      null,
      1,
      true,
      {},
      [],
    ])(
      "rejects invalid reference path %j",
      (path) => {
        expectIntegrityError(() =>
          validate(
            reference(ENTITY_ID, path),
            EXPECTATION,
          ),
        );
      },
    );
  },
);

/* =========================================================
   Invalid reference expectations
========================================================= */

describe.each(validators)(
  "$name invalid reference expectations",
  ({ collection, validate }) => {
    const canonicalPath = growthDocumentPathString(
      USER_ID,
      collection,
      ENTITY_ID,
    );

    const documentReference =
      reference(ENTITY_ID, canonicalPath);

    const invalidIdentifiers = [
      "",
      " ",
      " leading",
      "trailing ",
      "invalid/id",
      ".",
      "..",
      "__reserved__",
      "invalid\nidentifier",
      "invalid\u0000identifier",
      "a".repeat(151),
      undefined,
      null,
      1,
      true,
      {},
      [],
    ];

    it.each(invalidIdentifiers)(
      "rejects invalid expected entity ID %j",
      (entityId) => {
        expectIntegrityError(() =>
          validate(
            documentReference,
            {
              ...EXPECTATION,
              entityId: entityId as string,
            },
          ),
        );
      },
    );

    it.each([
      "",
      undefined,
      null,
      1,
      true,
      {},
      [],
    ])(
      "rejects invalid expected owner %j",
      (userId) => {
        expectIntegrityError(() =>
          validate(
            documentReference,
            {
              ...EXPECTATION,
              userId: userId as string,
            },
          ),
        );
      },
    );
  },
);
