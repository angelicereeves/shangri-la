import {
  describe,
  expect,
  it,
} from "vitest";

import {
  growthTimestampInputSchema,
  growthCanonicalTimestampSchema,
  isCanonicalGrowthTimestamp,
  normalizeGrowthTimestamp,
  currentGrowthTimestamp,
  assertCanonicalGrowthTimestamp,
  compareGrowthTimestamps,
  growthTimestampMilliseconds,
  growthElapsedMilliseconds,
} from "./growthTimestamps";

const canonical = "2026-12-11T13:30:00.000Z";

describe("Growth timestamp normalization", () => {
  it.each([
    "2026-12-11T13:30:00.000Z",
    "2026-12-11T14:30:00.000+01:00",
    "2026-12-11T15:30:00.000+02:00",
    "2026-12-11T08:30:00.000-05:00",
    "2026-12-11T19:00:00.000+05:30",
  ])("normalizes equivalent instant %s", (value) => {
    expect(
      normalizeGrowthTimestamp(value),
    ).toBe(canonical);
  });

  it("normalizes across midnight", () => {
    expect(
      normalizeGrowthTimestamp(
        "2026-12-12T00:30:00.000+02:00",
      ),
    ).toBe(
      "2026-12-11T22:30:00.000Z",
    );
  });

  it("normalizes across calendar years", () => {
    expect(
      normalizeGrowthTimestamp(
        "2027-01-01T00:30:00.000+02:00",
      ),
    ).toBe(
      "2026-12-31T22:30:00.000Z",
    );
  });

  it("preserves millisecond precision", () => {
    expect(
      normalizeGrowthTimestamp(
        "2026-12-11T14:30:00.123+01:00",
      ),
    ).toBe(
      "2026-12-11T13:30:00.123Z",
    );
  });

  it("accepts valid leap-day timestamps", () => {
    expect(
      normalizeGrowthTimestamp(
        "2028-02-29T12:00:00.000Z",
      ),
    ).toBe(
      "2028-02-29T12:00:00.000Z",
    );
  });

  it.each([
    undefined,
    null,
    123,
    {},
    "",
    "2026-12-11",
    "2026-12-11T13:30:00.000",
    "2026-12-11T13:30:00Z",
    "2026-12-11T13:30:00.123456Z",
    "2026-02-29T13:30:00.000Z",
    "2026-02-30T13:30:00.000Z",
    "2026-13-01T13:30:00.000Z",
    "2026-12-11T25:30:00.000Z",
    "2026-12-11T13:60:00.000Z",
    "2026-12-11T13:30:60.000Z",
    " 2026-12-11T13:30:00.000Z",
    "2026-12-11T13:30:00.000Z ",
    "invalid",
  ])("rejects invalid timestamp %j", (value) => {
    expect(() =>
      normalizeGrowthTimestamp(value),
    ).toThrow();
  });

  it("rejects normalization outside supported years", () => {
    expect(() =>
      normalizeGrowthTimestamp(
        "0001-01-01T00:00:00.000+01:00",
      ),
    ).toThrow();

    expect(() =>
      normalizeGrowthTimestamp(
        "9999-12-31T23:59:59.999-01:00",
      ),
    ).toThrow();
  });
});

describe("Canonical Growth timestamps", () => {
  it("recognizes canonical UTC timestamps", () => {
    expect(
      isCanonicalGrowthTimestamp(canonical),
    ).toBe(true);
  });

  it.each([
    undefined,
    null,
    123,
    "",
    "2026-12-11T14:30:00.000+01:00",
    "2026-12-11T13:30:00.000+00:00",
    "2026-12-11T13:30:00Z",
    "2026-12-11T13:30:00.00Z",
    "2026-12-11T13:30:00.0000Z",
    "2026-02-30T13:30:00.000Z",
    "2026-12-11T24:00:00.000Z",
    "0000-01-01T00:00:00.000Z",
    "+010000-01-01T00:00:00.000Z",
  ])("rejects noncanonical timestamp %j", (value) => {
    expect(
      isCanonicalGrowthTimestamp(value),
    ).toBe(false);
  });

  it("accepts the minimum supported year", () => {
    expect(
      isCanonicalGrowthTimestamp(
        "0001-01-01T00:00:00.000Z",
      ),
    ).toBe(true);
  });

  it("accepts the maximum supported year", () => {
    expect(
      isCanonicalGrowthTimestamp(
        "9999-12-31T23:59:59.999Z",
      ),
    ).toBe(true);
  });

  it("distinguishes input and stored timestamp schemas", () => {
    const offset =
      "2026-12-11T14:30:00.000+01:00";

    expect(
      growthTimestampInputSchema.safeParse(offset).success,
    ).toBe(true);

    expect(
      growthCanonicalTimestampSchema.safeParse(offset).success,
    ).toBe(false);

    expect(
      growthCanonicalTimestampSchema.safeParse(canonical).success,
    ).toBe(true);
  });

  it("accepts canonical timestamps in integrity assertions", () => {
    expect(() =>
      assertCanonicalGrowthTimestamp(canonical),
    ).not.toThrow();
  });

  it("rejects invalid stored timestamps", () => {
    expect(() =>
      assertCanonicalGrowthTimestamp(
        "2026-12-11T14:30:00.000+01:00",
      ),
    ).toThrow();
  });
});

describe("Growth timestamp generation", () => {
  it("generates canonical UTC timestamps", () => {
    expect(
      isCanonicalGrowthTimestamp(
        currentGrowthTimestamp(),
      ),
    ).toBe(true);
  });

  it("supports deterministic clock injection", () => {
    expect(
      currentGrowthTimestamp(
        new Date(canonical),
      ),
    ).toBe(canonical);
  });

  it("rejects invalid clock values", () => {
    expect(() =>
      currentGrowthTimestamp(
        new Date(NaN),
      ),
    ).toThrow();
  });

  it("does not mutate the supplied clock value", () => {
    const date = new Date(canonical);
    const original = date.getTime();

    currentGrowthTimestamp(date);

    expect(date.getTime()).toBe(original);
  });
});

describe("Growth chronological comparisons", () => {
  const earlier =
    "2026-12-11T13:29:59.999Z";

  const later =
    "2026-12-11T13:30:00.001Z";

  it("orders earlier timestamps first", () => {
    expect(
      compareGrowthTimestamps(earlier, canonical),
    ).toBe(-1);
  });

  it("orders later timestamps last", () => {
    expect(
      compareGrowthTimestamps(later, canonical),
    ).toBe(1);
  });

  it("recognizes identical timestamps", () => {
    expect(
      compareGrowthTimestamps(canonical, canonical),
    ).toBe(0);
  });

  it("rejects noncanonical comparison operands", () => {
    expect(() =>
      compareGrowthTimestamps(
        canonical,
        "2026-12-11T14:30:00.000+01:00",
      ),
    ).toThrow();
  });

  it("converts canonical timestamps to milliseconds", () => {
    expect(
      growthTimestampMilliseconds(canonical),
    ).toBe(Date.parse(canonical));
  });

  it("calculates elapsed milliseconds", () => {
    expect(
      growthElapsedMilliseconds(earlier, later),
    ).toBe(2);
  });

  it("supports zero elapsed duration", () => {
    expect(
      growthElapsedMilliseconds(canonical, canonical),
    ).toBe(0);
  });

  it("rejects negative elapsed duration", () => {
    expect(() =>
      growthElapsedMilliseconds(later, earlier),
    ).toThrow();
  });

  it("calculates duration across a daylight-saving transition", () => {
    const start = normalizeGrowthTimestamp(
      "2026-03-29T01:30:00.000+01:00",
    );

    const end = normalizeGrowthTimestamp(
      "2026-03-29T03:30:00.000+02:00",
    );

    expect(
      growthElapsedMilliseconds(start, end),
    ).toBe(60 * 60 * 1000);
  });
});
