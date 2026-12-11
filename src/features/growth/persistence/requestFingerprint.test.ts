import { createHash } from "node:crypto";

import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  growthRequestFingerprintSchema,
} from "@/lib/validation/growth/receipts";

import {
  normalizeGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  canonicalizeGrowthMutationRequest,
  createGrowthRequestFingerprint,
} from "./requestFingerprint";

function fingerprint(payload: unknown): string {
  return createGrowthRequestFingerprint(
    "skill.create",
    payload,
  );
}

/* =========================================================
   Deterministic encoding
========================================================= */

describe("Growth deterministic request encoding", () => {
  it("produces the expected canonical representation", () => {
    expect(
      canonicalizeGrowthMutationRequest(
        "skill.create",
        {
          title: "Guitar",
          favorite: false,
        },
      ),
    ).toBe(
      '{"fingerprintVersion":1,' +
      '"operationType":"skill.create",' +
      '"payload":{"favorite":false,"title":"Guitar"}}',
    );
  });

  it("ignores top-level property ordering", () => {
    expect(
      fingerprint({
        title: "Guitar",
        favorite: false,
      }),
    ).toBe(
      fingerprint({
        favorite: false,
        title: "Guitar",
      }),
    );
  });

  it("ignores nested property ordering", () => {
    expect(
      fingerprint({
        organization: {
          kind: "category",
          id: "category-1",
        },
      }),
    ).toBe(
      fingerprint({
        organization: {
          id: "category-1",
          kind: "category",
        },
      }),
    );
  });

  it("ignores property ordering inside array objects", () => {
    expect(
      fingerprint({
        items: [
          { id: "one", order: 0 },
          { id: "two", order: 1 },
        ],
      }),
    ).toBe(
      fingerprint({
        items: [
          { order: 0, id: "one" },
          { order: 1, id: "two" },
        ],
      }),
    );
  });

  it("preserves array ordering", () => {
    expect(
      fingerprint({
        tagIds: ["one", "two"],
      }),
    ).not.toBe(
      fingerprint({
        tagIds: ["two", "one"],
      }),
    );
  });

  it("supports empty objects", () => {
    expect(fingerprint({})).toBe(
      fingerprint({}),
    );
  });

  it("supports empty arrays", () => {
    expect(
      fingerprint({ items: [] }),
    ).not.toBe(
      fingerprint({ items: {} }),
    );
  });

  it("handles numeric-looking property names deterministically", () => {
    expect(
      fingerprint({
        "10": "ten",
        "2": "two",
      }),
    ).toBe(
      fingerprint({
        "2": "two",
        "10": "ten",
      }),
    );
  });

  it("supports null-prototype objects", () => {
    const payload = Object.assign(
      Object.create(null),
      { title: "Guitar" },
    );

    expect(fingerprint(payload)).toBe(
      fingerprint({ title: "Guitar" }),
    );
  });
});

/* =========================================================
   Fingerprint format
========================================================= */

describe("Growth request fingerprint format", () => {
  it("produces a valid lowercase SHA-256 fingerprint", () => {
    const result = fingerprint({
      title: "Guitar",
    });

    expect(result).toHaveLength(64);

    expect(
      growthRequestFingerprintSchema.safeParse(
        result,
      ).success,
    ).toBe(true);
  });

  it("hashes the canonical UTF-8 representation", () => {
    const expected = createHash("sha256")
      .update(
        '{"fingerprintVersion":1,' +
        '"operationType":"skill.create",' +
        '"payload":{"title":"Guitar"}}',
        "utf8",
      )
      .digest("hex");

    expect(
      fingerprint({ title: "Guitar" }),
    ).toBe(expected);
  });

  it("produces stable repeated fingerprints", () => {
    const payload = {
      title: "Guitar",
      tagIds: ["music", "creative"],
    };

    const expected = fingerprint(payload);

    for (let index = 0; index < 100; index++) {
      expect(fingerprint(payload)).toBe(expected);
    }
  });

  it("supports Unicode text", () => {
    expect(
      fingerprint({
        title: "日本語 — Éducation 🎸",
      }),
    ).toBe(
      fingerprint({
        title: "日本語 — Éducation 🎸",
      }),
    );
  });
});

/* =========================================================
   Mutation distinctions
========================================================= */

describe("Growth fingerprint distinctions", () => {
  it("distinguishes different operation types", () => {
    const payload = {
      entityId: "skill-1",
      expectedVersion: 1,
    };

    expect(
      createGrowthRequestFingerprint(
        "skill.archive",
        payload,
      ),
    ).not.toBe(
      createGrowthRequestFingerprint(
        "skill.restore",
        payload,
      ),
    );
  });

  it("distinguishes changed entity identifiers", () => {
    expect(
      fingerprint({ entityId: "skill-1" }),
    ).not.toBe(
      fingerprint({ entityId: "skill-2" }),
    );
  });

  it("distinguishes changed expected versions", () => {
    expect(
      fingerprint({ expectedVersion: 1 }),
    ).not.toBe(
      fingerprint({ expectedVersion: 2 }),
    );
  });

  it("distinguishes changed text", () => {
    expect(
      fingerprint({ title: "Guitar" }),
    ).not.toBe(
      fingerprint({ title: "Piano" }),
    );
  });

  it("distinguishes booleans", () => {
    expect(
      fingerprint({ favorite: true }),
    ).not.toBe(
      fingerprint({ favorite: false }),
    );
  });

  it("distinguishes numbers from strings", () => {
    expect(
      fingerprint({ value: 1 }),
    ).not.toBe(
      fingerprint({ value: "1" }),
    );
  });

  it("distinguishes null from omitted properties", () => {
    expect(
      fingerprint({ value: null }),
    ).not.toBe(
      fingerprint({}),
    );
  });

  it("distinguishes empty strings from omitted properties", () => {
    expect(
      fingerprint({ notes: "" }),
    ).not.toBe(
      fingerprint({}),
    );
  });

  it("distinguishes different Unicode values", () => {
    expect(
      fingerprint({ title: "Guitar 🎸" }),
    ).not.toBe(
      fingerprint({ title: "Piano 🎹" }),
    );
  });

  it("escapes JSON delimiters without ambiguity", () => {
    expect(
      fingerprint({
        title: 'a","favorite":true',
      }),
    ).not.toBe(
      fingerprint({
        title: "a",
        favorite: true,
      }),
    );
  });
});

/* =========================================================
   Normalized payload behavior
========================================================= */

describe("Growth normalized fingerprint payloads", () => {
  it("omits undefined object properties", () => {
    expect(
      fingerprint({
        title: "Guitar",
        notes: undefined,
      }),
    ).toBe(
      fingerprint({
        title: "Guitar",
      }),
    );
  });

  it("omits nested undefined object properties", () => {
    expect(
      fingerprint({
        metadata: {
          notes: undefined,
        },
      }),
    ).toBe(
      fingerprint({
        metadata: {},
      }),
    );
  });

  it("treats positive and negative zero identically", () => {
    expect(
      fingerprint({ value: 0 }),
    ).toBe(
      fingerprint({ value: -0 }),
    );
  });

  it("supports equivalent normalized timestamps", () => {
    const first = normalizeGrowthTimestamp(
      "2026-12-11T12:00:00.000Z",
    );

    const second = normalizeGrowthTimestamp(
      "2026-12-11T13:00:00.000+01:00",
    );

    expect(
      fingerprint({ occurredAt: first }),
    ).toBe(
      fingerprint({ occurredAt: second }),
    );
  });

  it("does not silently normalize arbitrary text", () => {
    expect(
      fingerprint({ title: " Guitar " }),
    ).not.toBe(
      fingerprint({ title: "Guitar" }),
    );
  });

  it("does not silently normalize timestamp strings", () => {
    expect(
      fingerprint({
        occurredAt: "2026-12-11T12:00:00.000Z",
      }),
    ).not.toBe(
      fingerprint({
        occurredAt: "2026-12-11T13:00:00.000+01:00",
      }),
    );
  });
});

/* =========================================================
   Invalid requests
========================================================= */

describe("Growth fingerprint input validation", () => {
  it.each([
    null,
    undefined,
    [],
    "payload",
    123,
    true,
    new Date(),
  ])("rejects invalid root payloads", (payload) => {
    expect(() => fingerprint(payload))
      .toThrow(GrowthDomainError);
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
  ])("rejects unsupported nested values", (value) => {
    expect(() => fingerprint({ value }))
      .toThrow(GrowthDomainError);
  });

  it.each([
    "unknown.create",
    "skill.",
    "skill.Create",
    "skill.create.extra",
    "",
  ])("rejects malformed operation type %s", (type) => {
    expect(() =>
      createGrowthRequestFingerprint(
        type as GrowthOperationType,
        {},
      ),
    ).toThrow(
      expect.objectContaining({
        code: "VALIDATION_FAILED",
      }),
    );
  });

  it("rejects circular references", () => {
    const payload: Record<string, unknown> = {};

    payload.self = payload;

    expect(() => fingerprint(payload))
      .toThrow(GrowthDomainError);
  });

  it("rejects undefined array elements", () => {
    expect(() =>
      fingerprint({
        items: [undefined],
      }),
    ).toThrow(GrowthDomainError);
  });

  it("rejects sparse arrays", () => {
    expect(() =>
      fingerprint({
        items: new Array(3),
      }),
    ).toThrow(GrowthDomainError);
  });

  it("rejects nested arrays", () => {
    expect(() =>
      fingerprint({
        items: [["one"]],
      }),
    ).toThrow(GrowthDomainError);
  });

  it("rejects excessive nesting", () => {
    let payload: Record<string, unknown> = {};

    for (
      let index = 0;
      index <= GROWTH_VALIDATION_LIMITS.maximumDocumentDepth;
      index++
    ) {
      payload = { child: payload };
    }

    expect(() => fingerprint(payload)).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
      }),
    );
  });

  it("rejects accessor properties without executing them", () => {
    let invoked = false;

    const payload = {
      get title() {
        invoked = true;
        return "Guitar";
      },
    };

    expect(() => fingerprint(payload))
      .toThrow(GrowthDomainError);

    expect(invoked).toBe(false);
  });
});

/* =========================================================
   Request size boundaries
========================================================= */

describe("Growth fingerprint request size limits", () => {
  const maximum =
    GROWTH_VALIDATION_LIMITS.maximumMutationRequestBytes;

  const overhead = new TextEncoder().encode(
    canonicalizeGrowthMutationRequest(
      "skill.create",
      { text: "" },
    ),
  ).byteLength;

  it("accepts requests at the exact byte limit", () => {
    expect(() =>
      fingerprint({
        text: "a".repeat(maximum - overhead),
      }),
    ).not.toThrow();
  });

  it("rejects requests exceeding the limit by one byte", () => {
    expect(() =>
      fingerprint({
        text: "a".repeat(maximum - overhead + 1),
      }),
    ).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
      }),
    );
  });

  it("measures Unicode size in UTF-8 bytes", () => {
    expect(() =>
      fingerprint({
        text: "🎸".repeat(
          Math.floor(maximum / 4) + 1,
        ),
      }),
    ).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
      }),
    );
  });

  it("accounts for JSON escaping in request size", () => {
    expect(() =>
      fingerprint({
        text: '"'.repeat(maximum / 2),
      }),
    ).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
      }),
    );
  });
});

/* =========================================================
   Input immutability
========================================================= */

describe("Growth fingerprint input immutability", () => {
  it("does not mutate frozen payloads", () => {
    const payload = Object.freeze({
      title: "Guitar",
      tagIds: Object.freeze([
        "music",
        "creative",
      ]),
      organization: Object.freeze({
        kind: "category",
        id: "category-1",
      }),
    });

    const before = JSON.stringify(payload);

    expect(() => fingerprint(payload))
      .not.toThrow();

    expect(JSON.stringify(payload)).toBe(before);
  });

  it("does not reorder input arrays", () => {
    const payload = {
      tagIds: ["z", "a", "m"],
    };

    fingerprint(payload);

    expect(payload.tagIds).toEqual([
      "z",
      "a",
      "m",
    ]);
  });

  it("supports shared noncircular references", () => {
    const shared = { title: "Guitar" };

    expect(
      fingerprint({
        first: shared,
        second: shared,
      }),
    ).toBe(
      fingerprint({
        first: { title: "Guitar" },
        second: { title: "Guitar" },
      }),
    );
  });
});
