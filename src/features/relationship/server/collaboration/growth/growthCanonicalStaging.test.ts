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
  FieldValue,
  Timestamp,
  type DocumentData,
  type Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthTransactionStaging,
} from "./growthTransactionStaging";

import {
  createGrowthWriteAuthorization,
} from "./growthWriteScope";

const app = initializeApp(
  { projectId: "demo-growth-canonical-staging" },
  "growth-canonical-staging-tests",
);

const database = getFirestore(app);

const OWNER = "owner-a";
const FIRST = "skill-a";
const SECOND = "skill-b";

afterAll(async () => {
  await deleteApp(app);
});

function reference(id = FIRST) {
  return growthAdminDocument(
    database,
    OWNER,
    COLLECTIONS.GROWTH_SKILLS,
    id,
  );
}

function fixture() {
  const native = {
    get: vi.fn(),
    create: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  };

  const transaction =
    native as unknown as Transaction;

  const authorization =
    createGrowthWriteAuthorization(
      database,
      {
        ownerUserId: OWNER,
        documents: [
          {
            collection: COLLECTIONS.GROWTH_SKILLS,
            documentId: FIRST,
            kind: "set",
          },
          {
            collection: COLLECTIONS.GROWTH_SKILLS,
            documentId: SECOND,
            kind: "create",
          },
        ],
      },
    );

  const authorizeWrite = vi.fn(authorization);

  const staging =
    createGrowthTransactionStaging({
      database,
      transaction,
      authorizeWrite,
      readScope: {
        ownerUserId: OWNER,
        documents: [],
        queries: [],
      },
    });

  return {
    native,
    transaction,
    authorizeWrite,
    staging,
  };
}

function expectNoNativeWrites(
  f: ReturnType<typeof fixture>,
): void {
  expect(f.native.set).not.toHaveBeenCalled();
  expect(f.native.create).not.toHaveBeenCalled();
  expect(f.native.delete).not.toHaveBeenCalled();
}

function expectInvalidPersistence(
  action: () => void,
): void {
  let capturedError: unknown;

  try {
    action();
  } catch (error) {
    capturedError = error;
  }

  expect(capturedError).toBeInstanceOf(GrowthDomainError);

  expect(capturedError).toMatchObject({
    code: "INTEGRITY_ERROR",
    message:
      "Collaborative Growth document contains invalid persistence data.",
  });
}

describe("Canonical Growth transaction staging", () => {
  it("preserves valid replacement data", () => {
    const f = fixture();

    const document = {
      title: "TypeScript",
      version: 2,
      metadata: {
        active: true,
      },
      tags: ["tag-a"],
    };

    f.staging.transaction.set(
      reference(),
      document,
    );

    expectNoNativeWrites(f);

    const prepared = f.staging.prepare();

    expect(prepared.writeCount).toBe(1);
    expect(prepared.inspect()[0].data)
      .toEqual(document);

    prepared.apply(f.transaction);

    expect(f.native.set)
      .toHaveBeenCalledExactlyOnceWith(
        reference(),
        document,
      );
  });

  it("preserves valid creation data", () => {
    const f = fixture();

    const document = {
      id: SECOND,
      userId: OWNER,
      title: "JavaScript",
      version: 1,
    };

    f.staging.transaction.create(
      reference(SECOND),
      document,
    );

    expectNoNativeWrites(f);

    f.staging.prepare().apply(f.transaction);

    expect(f.native.create)
      .toHaveBeenCalledExactlyOnceWith(
        reference(SECOND),
        document,
      );
  });

  it.each([
    undefined,
    NaN,
    Infinity,
    BigInt(1),
    Symbol("invalid"),
    () => true,
    new Date(),
    new Map(),
    Timestamp.now(),
    FieldValue.serverTimestamp(),
    FieldValue.delete(),
    FieldValue.increment(1),
    FieldValue.arrayUnion("tag-a"),
  ])(
    "rejects invalid replacement data before authorization: %s",
    (value) => {
      const f = fixture();

      expectInvalidPersistence(() => {
        f.staging.transaction.set(
          reference(),
          { value },
        );
      });

      expect(f.authorizeWrite)
        .not.toHaveBeenCalled();

      expect(() =>
        f.staging.prepare(),
      ).toThrow();

      expectNoNativeWrites(f);
    },
  );

  it.each([
    undefined,
    NaN,
    new Date(),
    FieldValue.serverTimestamp(),
    FieldValue.delete(),
  ])(
    "rejects invalid creation data before authorization: %s",
    (value) => {
      const f = fixture();

      expectInvalidPersistence(() => {
        f.staging.transaction.create(
          reference(SECOND),
          { value },
        );
      });

      expect(f.authorizeWrite)
        .not.toHaveBeenCalled();

      expect(() =>
        f.staging.prepare(),
      ).toThrow();

      expectNoNativeWrites(f);
    },
  );

  it("discards earlier valid writes after invalid serialization", () => {
    const f = fixture();

    f.staging.transaction.set(
      reference(),
      { title: "Valid replacement" },
    );

    expectInvalidPersistence(() => {
      f.staging.transaction.create(
        reference(SECOND),
        {
          title: "Invalid creation",
          metadata: {
            value: undefined,
          },
        },
      );
    });

    expect(f.authorizeWrite)
      .toHaveBeenCalledTimes(1);

    expect(() =>
      f.staging.prepare(),
    ).toThrow();

    expectNoNativeWrites(f);
  });

  it("cannot recover a discarded buffer", () => {
    const f = fixture();

    expectInvalidPersistence(() => {
      f.staging.transaction.set(
        reference(),
        { title: undefined },
      );
    });

    expect(() =>
      f.staging.transaction.set(
        reference(),
        { title: "Valid replacement" },
      ),
    ).toThrow();

    expect(() =>
      f.staging.prepare(),
    ).toThrow();

    expectNoNativeWrites(f);
  });

  it("rejects hidden properties before authorization", () => {
    const f = fixture();

    const document = Object.defineProperty(
      { title: "Growth" },
      "hidden",
      {
        enumerable: false,
        value: "Unexpected data",
      },
    );

    expectInvalidPersistence(() => {
      f.staging.transaction.set(
        reference(),
        document,
      );
    });

    expect(f.authorizeWrite)
      .not.toHaveBeenCalled();

    expectNoNativeWrites(f);
  });

  it("rejects nested accessors without invoking them", () => {
    const f = fixture();

    const getter = vi.fn(() => "Unexpected data");

    const metadata = Object.defineProperty(
      {},
      "hidden",
      {
        enumerable: true,
        get: getter,
      },
    );

    expectInvalidPersistence(() => {
      f.staging.transaction.set(
        reference(),
        { metadata },
      );
    });

    expect(getter).not.toHaveBeenCalled();

    expect(f.authorizeWrite)
      .not.toHaveBeenCalled();

    expectNoNativeWrites(f);
  });

  it("rejects custom class instances before they can be flattened", () => {
    const f = fixture();

    class CustomDocument {
      title = "Growth";
    }

    expectInvalidPersistence(() => {
      f.staging.transaction.set(
        reference(),
        { metadata: new CustomDocument() },
      );
    });

    expect(f.authorizeWrite)
      .not.toHaveBeenCalled();

    expectNoNativeWrites(f);
  });

  it("rejects circular references without native writes", () => {
    const f = fixture();

    const document: DocumentData = {
      title: "Growth",
    };

    document.self = document;

    expectInvalidPersistence(() => {
      f.staging.transaction.set(
        reference(),
        document,
      );
    });

    expectNoNativeWrites(f);
  });

  it("isolates source changes after successful staging", () => {
    const f = fixture();

    const document = {
      title: "Original",
      metadata: {
        active: true,
      },
      tags: ["tag-a"],
    };

    f.staging.transaction.set(
      reference(),
      document,
    );

    document.title = "Changed";
    document.metadata.active = false;
    document.tags.push("tag-b");

    f.staging.prepare().apply(f.transaction);

    expect(f.native.set)
      .toHaveBeenCalledExactlyOnceWith(
        reference(),
        {
          title: "Original",
          metadata: {
            active: true,
          },
          tags: ["tag-a"],
        },
      );
  });

  it("isolates authorization callback mutations", () => {
    const f = fixture();

    f.authorizeWrite.mockImplementationOnce(
      (write) => {
        write.data.title = "Changed";
        write.data.metadata = {
          active: false,
        };
      },
    );

    f.staging.transaction.set(
      reference(),
      {
        title: "Original",
        metadata: {
          active: true,
        },
      },
    );

    f.staging.prepare().apply(f.transaction);

    expect(f.native.set)
      .toHaveBeenCalledExactlyOnceWith(
        reference(),
        {
          title: "Original",
          metadata: {
            active: true,
          },
        },
      );
  });

  it("isolates inspection mutations before application", () => {
    const f = fixture();

    f.staging.transaction.set(
      reference(),
      {
        title: "Original",
        tags: ["tag-a"],
      },
    );

    const prepared = f.staging.prepare();

    const inspected = prepared.inspect();

    inspected[0].data.title = "Changed";
    inspected[0].data.tags.push("tag-b");

    prepared.apply(f.transaction);

    expect(f.native.set)
      .toHaveBeenCalledExactlyOnceWith(
        reference(),
        {
          title: "Original",
          tags: ["tag-a"],
        },
      );
  });

  it("preserves valid multi-document write ordering", () => {
    const f = fixture();

    f.staging.transaction.set(
      reference(),
      { title: "Updated parent" },
    );

    f.staging.transaction.create(
      reference(SECOND),
      { title: "Created document" },
    );

    const prepared = f.staging.prepare();

    expect(prepared.writeCount).toBe(2);

    expect(
      prepared.inspect().map(
        (write) => write.kind,
      ),
    ).toEqual(["set", "create"]);

    prepared.apply(f.transaction);

    expect(
      f.native.set.mock.invocationCallOrder[0],
    ).toBeLessThan(
      f.native.create.mock.invocationCallOrder[0],
    );
  });
});
