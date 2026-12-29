import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  FieldValue,
  Timestamp,
  GeoPoint,
} from "firebase-admin/firestore";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  prepareGrowthFirestoreData,
  estimateGrowthDocumentBytes,
} from "@/lib/firebase/growthSerialization";

import {
  copyCollaborativeGrowthDocument,
} from "./growthCanonicalCopy";

/* =========================================================
   Fixtures
========================================================= */

function createDocument() {
  return {
    id: "skill-a",
    userId: "owner-a",
    schemaVersion: 1,
    version: 2,
    title: "TypeScript",
    description: "Improve programming skills.",
    normalizedTitle: "typescript",
    favorite: false,
    currentProficiency: 0,
    createdAt: "2026-12-29T10:00:00.000Z",
    updatedAt: "2026-12-29T11:00:00.000Z",
    tagIds: ["tag-a", "tag-b"],
    dependencyIds: [],
  };
}

function expectIntegrityFailure(
  value: unknown,
): void {
  const action = () =>
    copyCollaborativeGrowthDocument(value);

  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({
      code: "INTEGRITY_ERROR",
      message:
        "Collaborative Growth document contains invalid persistence data.",
    }),
  );
}

/* =========================================================
   Canonical document compatibility
========================================================= */

describe("Collaborative Growth canonical document copying", () => {
  it("preserves a complete canonical document", () => {
    const document = createDocument();

    expect(
      copyCollaborativeGrowthDocument(document),
    ).toEqual(document);
  });

  it("returns an independent root object", () => {
    const document = createDocument();

    expect(
      copyCollaborativeGrowthDocument(document),
    ).not.toBe(document);
  });

  it("returns independent arrays", () => {
    const document = createDocument();

    const copied =
      copyCollaborativeGrowthDocument(document);

    expect(copied.tagIds).not.toBe(document.tagIds);
    expect(copied.tagIds).toEqual(document.tagIds);
  });

  it("preserves supported scalar values", () => {
    const document = {
      text: "Growth",
      zero: 0,
      negative: -5,
      fraction: 0.25,
      enabled: true,
      disabled: false,
      optional: null,
      empty: "",
    };

    expect(
      copyCollaborativeGrowthDocument(document),
    ).toEqual(document);
  });

  it("preserves nested objects and arrays", () => {
    const document = {
      sections: [
        {
          title: "Learning",
          entries: ["one", "two"],
          metadata: {
            active: true,
          },
        },
      ],
    };

    expect(
      copyCollaborativeGrowthDocument(document),
    ).toEqual(document);
  });

  it("preserves empty objects and arrays", () => {
    expect(
      copyCollaborativeGrowthDocument({
        metadata: {},
        entries: [],
      }),
    ).toEqual({
      metadata: {},
      entries: [],
    });
  });

  it("supports null-prototype objects", () => {
    const document = Object.assign(
      Object.create(null),
      { title: "Growth" },
    );

    expect(
      copyCollaborativeGrowthDocument(document),
    ).toEqual({
      title: "Growth",
    });
  });

  it("accepts frozen canonical documents", () => {
    const document = Object.freeze({
      title: "Growth",
      entries: Object.freeze(["one", "two"]),
      metadata: Object.freeze({
        active: true,
      }),
    });

    expect(
      copyCollaborativeGrowthDocument(document),
    ).toEqual(document);
  });

  it("accepts repeated non-circular references", () => {
    const shared = { title: "Shared" };

    const copied =
      copyCollaborativeGrowthDocument({
        first: shared,
        second: shared,
      });

    expect(copied.first).toEqual(shared);
    expect(copied.second).toEqual(shared);
    expect(copied.first).not.toBe(shared);
    expect(copied.first).not.toBe(copied.second);
  });

  it("accepts existing canonical preparation output", () => {
    const prepared = prepareGrowthFirestoreData({
      ...createDocument(),
      optional: undefined,
      metadata: {
        description: undefined,
        active: true,
      },
    });

    expect(
      copyCollaborativeGrowthDocument(prepared),
    ).toEqual(prepared);
  });

  it("preserves Unicode values", () => {
    const document = {
      title: "Shqipëri",
      description: "日本語 — Growth 🌱",
    };

    expect(
      copyCollaborativeGrowthDocument(document),
    ).toEqual(document);
  });
});

/* =========================================================
   Unsupported persistence values
========================================================= */

describe("Collaborative Growth unsupported values", () => {
  it.each([
    null,
    undefined,
    true,
    123,
    "document",
    [],
    new Date(),
  ])("rejects invalid document roots: %s", (value) => {
    expectIntegrityFailure(value);
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
    BigInt(1),
    Symbol("value"),
    () => true,
    new Date(),
    new Map(),
    new Set(),
    /pattern/,
    new Uint8Array([1, 2]),
    Timestamp.now(),
    new GeoPoint(10, 20),
    FieldValue.serverTimestamp(),
    FieldValue.delete(),
    FieldValue.increment(1),
    FieldValue.arrayUnion("entry"),
    FieldValue.arrayRemove("entry"),
  ])("rejects unsupported nested values: %s", (value) => {
    expectIntegrityFailure({ value });
  });

  it("rejects custom class instances", () => {
    class CustomDocument {
      title = "Growth";
    }

    expectIntegrityFailure({
      nested: new CustomDocument(),
    });
  });

  it("rejects undefined root properties", () => {
    expectIntegrityFailure({
      title: "Growth",
      description: undefined,
    });
  });

  it("rejects undefined nested properties", () => {
    expectIntegrityFailure({
      metadata: {
        description: undefined,
      },
    });
  });

  it("rejects undefined properties inside arrays", () => {
    expectIntegrityFailure({
      entries: [
        {
          description: undefined,
        },
      ],
    });
  });

  it("rejects undefined array elements", () => {
    expectIntegrityFailure({
      entries: ["one", undefined],
    });
  });

  it("rejects sparse arrays", () => {
    const entries = new Array(3);

    entries[0] = "one";
    entries[2] = "three";

    expectIntegrityFailure({ entries });
  });

  it("rejects directly nested arrays", () => {
    expectIntegrityFailure({
      entries: [["one"], ["two"]],
    });
  });
});

/* =========================================================
   Lossless structural enforcement
========================================================= */

describe("Collaborative Growth lossless structure", () => {
  it("rejects enumerable getters without invoking them", () => {
    const getter = vi.fn(() => "Growth");

    const document = Object.defineProperty(
      {},
      "title",
      {
        enumerable: true,
        get: getter,
      },
    );

    expectIntegrityFailure(document);
    expect(getter).not.toHaveBeenCalled();
  });

  it("rejects non-enumerable getters without invoking them", () => {
    const getter = vi.fn(() => "Private");

    const document = Object.defineProperty(
      { title: "Growth" },
      "hidden",
      {
        enumerable: false,
        get: getter,
      },
    );

    expectIntegrityFailure(document);
    expect(getter).not.toHaveBeenCalled();
  });

  it("rejects setter-only properties", () => {
    const setter = vi.fn();

    const document = Object.defineProperty(
      {},
      "title",
      {
        enumerable: true,
        set: setter,
      },
    );

    expectIntegrityFailure(document);
    expect(setter).not.toHaveBeenCalled();
  });

  it("rejects non-enumerable object properties", () => {
    const document = Object.defineProperty(
      { title: "Growth" },
      "hidden",
      {
        value: "private",
        enumerable: false,
      },
    );

    expectIntegrityFailure(document);
  });

  it("rejects nested non-enumerable properties", () => {
    const metadata = Object.defineProperty(
      {},
      "hidden",
      {
        value: true,
        enumerable: false,
      },
    );

    expectIntegrityFailure({ metadata });
  });

  it("rejects non-enumerable array elements", () => {
    const entries = ["one"];

    Object.defineProperty(entries, "0", {
      enumerable: false,
    });

    expectIntegrityFailure({ entries });
  });

  it("rejects named array properties", () => {
    const entries = Object.assign(
      ["one", "two"],
      { unexpected: true },
    );

    expectIntegrityFailure({ entries });
  });

  it("rejects non-enumerable named array properties", () => {
    const entries = ["one"];

    Object.defineProperty(entries, "hidden", {
      value: true,
      enumerable: false,
    });

    expectIntegrityFailure({ entries });
  });

  it("rejects array accessors without invoking them", () => {
    const getter = vi.fn(() => "one");

    const entries = ["one"];

    Object.defineProperty(entries, "0", {
      enumerable: true,
      get: getter,
    });

    expectIntegrityFailure({ entries });
    expect(getter).not.toHaveBeenCalled();
  });

  it("rejects array subclasses", () => {
    class CustomArray extends Array<string> {}

    const entries = new CustomArray();

    entries.push("one");

    expectIntegrityFailure({ entries });
  });

  it("rejects symbol properties on objects", () => {
    expectIntegrityFailure({
      title: "Growth",
      [Symbol("hidden")]: true,
    });
  });

  it("rejects symbol properties on arrays", () => {
    const entries = Object.assign(
      ["one"],
      { [Symbol("hidden")]: true },
    );

    expectIntegrityFailure({ entries });
  });

  it("rejects circular object references", () => {
    const document: Record<string, unknown> = {};

    document.self = document;

    expectIntegrityFailure(document);
  });

  it("rejects circular array references", () => {
    const entries: unknown[] = [];

    entries.push(entries);

    expectIntegrityFailure({ entries });
  });

  it("rejects indirect circular references", () => {
    const first: Record<string, unknown> = {};
    const second = { first };

    first.second = second;

    expectIntegrityFailure({ first });
  });

  it.each([
    "",
    "__proto__",
    "__reserved__",
    "a".repeat(1501),
    "é".repeat(751),
  ])("rejects invalid field names: %s", (key) => {
    expectIntegrityFailure({
      [key]: "value",
    });
  });
});

/* =========================================================
   Persistence limits
========================================================= */

describe("Collaborative Growth persistence limits", () => {
  it("accepts the exact document size limit", () => {
    const overhead =
      estimateGrowthDocumentBytes({ text: "" });

    const document = {
      text: "a".repeat(
        GROWTH_VALIDATION_LIMITS.maximumDocumentBytes -
          overhead,
      ),
    };

    expect(
      copyCollaborativeGrowthDocument(document),
    ).toEqual(document);
  });

  it("rejects documents one byte above the size limit", () => {
    const overhead =
      estimateGrowthDocumentBytes({ text: "" });

    expectIntegrityFailure({
      text: "a".repeat(
        GROWTH_VALIDATION_LIMITS.maximumDocumentBytes -
          overhead +
          1,
      ),
    });
  });

  it("enforces document size using UTF-8 bytes", () => {
    expectIntegrityFailure({
      text: "é".repeat(
        GROWTH_VALIDATION_LIMITS.maximumDocumentBytes,
      ),
    });
  });

  it("rejects excessive nesting", () => {
    let document: Record<string, unknown> = {
      value: true,
    };

    for (
      let index = 0;
      index <=
        GROWTH_VALIDATION_LIMITS.maximumDocumentDepth;
      index++
    ) {
      document = { nested: document };
    }

    expectIntegrityFailure(document);
  });
});

/* =========================================================
   Mutation isolation
========================================================= */

describe("Collaborative Growth copy isolation", () => {
  it("isolates subsequent source mutations", () => {
    const document = {
      metadata: {
        title: "Original",
      },
      entries: ["one"],
    };

    const copied =
      copyCollaborativeGrowthDocument(document);

    document.metadata.title = "Changed";
    document.entries.push("two");

    expect(copied).toEqual({
      metadata: {
        title: "Original",
      },
      entries: ["one"],
    });
  });

  it("isolates subsequent copy mutations", () => {
    const document = {
      metadata: {
        title: "Original",
      },
      entries: ["one"],
    };

    const copied =
      copyCollaborativeGrowthDocument(document);

    copied.metadata = {
      title: "Changed",
    };

    copied.entries = ["two"];

    expect(document).toEqual({
      metadata: {
        title: "Original",
      },
      entries: ["one"],
    });
  });

  it("produces independent results across repeated calls", () => {
    const document = createDocument();

    const first =
      copyCollaborativeGrowthDocument(document);

    const second =
      copyCollaborativeGrowthDocument(document);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.tagIds).not.toBe(second.tagIds);
  });

  it("does not mutate rejected documents", () => {
    const document = {
      title: "Growth",
      description: undefined,
    };

    expectIntegrityFailure(document);

    expect(
      Object.hasOwn(document, "description"),
    ).toBe(true);

    expect(document.description).toBeUndefined();
  });
});
