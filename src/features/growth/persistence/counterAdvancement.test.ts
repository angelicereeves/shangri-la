import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_INITIAL_REVISION_NUMBER,
  GROWTH_INITIAL_PROJECTION_VERSION,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  growthEventSequenceSchema,
  growthRevisionNumberSchema,
  growthProjectionVersionSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  isValidGrowthEventSequence,
  isValidGrowthRevisionNumber,
  isValidGrowthProjectionVersion,
  getNextGrowthEventSequence,
  getInitialGrowthRevisionNumber,
  getNextGrowthRevisionNumber,
  getInitialGrowthProjectionVersion,
  getNextGrowthProjectionVersion,
  resolveGrowthProjectionVersion,
} from "./counterAdvancement";

const maximumVersion =
  GROWTH_VALIDATION_LIMITS.maximumVersion;

const maximumSequence =
  GROWTH_VALIDATION_LIMITS.maximumSequence;

const invalidCounters = [
  null,
  undefined,
  "",
  "1",
  true,
  false,
  {},
  [],
  0,
  -0,
  -1,
  -100,
  0.5,
  1.5,
  NaN,
  Infinity,
  -Infinity,
  Number.MAX_SAFE_INTEGER + 1,
];

function expectDomainError(
  action: () => unknown,
  code: GrowthDomainError["code"],
): void {
  expect(action).toThrow(GrowthDomainError);

  expect(action).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Counter validation
========================================================= */

describe("Growth persistence counter validation", () => {
  const validators = [
    {
      name: "event sequence",
      validate: isValidGrowthEventSequence,
      maximum: maximumSequence,
    },
    {
      name: "revision number",
      validate: isValidGrowthRevisionNumber,
      maximum: maximumVersion,
    },
    {
      name: "projection version",
      validate: isValidGrowthProjectionVersion,
      maximum: maximumVersion,
    },
  ];

  describe.each(validators)(
    "$name",
    ({ validate, maximum }) => {
      it.each(invalidCounters)(
        "rejects invalid counter %j",
        (value) => {
          expect(validate(value)).toBe(false);
        },
      );

      it.each([1, 2, 100, 10000])(
        "accepts valid counter %i",
        (value) => {
          expect(validate(value)).toBe(true);
        },
      );

      it("accepts the configured maximum", () => {
        expect(validate(maximum)).toBe(true);
      });

      it("accepts the value below the maximum", () => {
        expect(validate(maximum - 1)).toBe(true);
      });

      it("rejects values above the maximum", () => {
        expect(validate(maximum + 1)).toBe(false);
      });
    },
  );
});

/* =========================================================
   Historical event sequences
========================================================= */

describe("Growth event sequence advancement", () => {
  it("initializes an empty stream at one", () => {
    expect(
      getNextGrowthEventSequence(undefined),
    ).toBe(1);
  });

  it.each([1, 2, 10, 100, 10000])(
    "advances sequence %i exactly once",
    (sequence) => {
      expect(
        getNextGrowthEventSequence(sequence),
      ).toBe(sequence + 1);
    },
  );

  it("advances to the maximum supported sequence", () => {
    expect(
      getNextGrowthEventSequence(maximumSequence - 1),
    ).toBe(maximumSequence);
  });

  it("rejects sequence exhaustion", () => {
    expectDomainError(
      () => getNextGrowthEventSequence(maximumSequence),
      "LIMIT_EXCEEDED",
    );
  });

  it.each(
    invalidCounters.filter(
      (value) => value !== undefined,
    ),
  )("rejects corrupted stored sequence %j", (value) => {
    expectDomainError(
      () => getNextGrowthEventSequence(value as number),
      "INTEGRITY_ERROR",
    );
  });

  it("allocates consecutive sequences deterministically", () => {
    let previous: number | undefined;

    for (let expected = 1; expected <= 1000; expected++) {
      previous = getNextGrowthEventSequence(previous);

      expect(previous).toBe(expected);
    }
  });

  it("does not maintain hidden mutable counter state", () => {
    for (let index = 0; index < 100; index++) {
      expect(getNextGrowthEventSequence(5)).toBe(6);
    }
  });
});

/* =========================================================
   Historical revision numbers
========================================================= */

describe("Growth revision number advancement", () => {
  it("uses the configured initial revision number", () => {
    expect(
      getInitialGrowthRevisionNumber(),
    ).toBe(GROWTH_INITIAL_REVISION_NUMBER);

    expect(
      getInitialGrowthRevisionNumber(),
    ).toBe(1);
  });

  it.each([1, 2, 10, 100, 10000])(
    "advances revision %i exactly once",
    (revision) => {
      expect(
        getNextGrowthRevisionNumber(revision),
      ).toBe(revision + 1);
    },
  );

  it("advances to the maximum supported revision", () => {
    expect(
      getNextGrowthRevisionNumber(maximumVersion - 1),
    ).toBe(maximumVersion);
  });

  it("rejects revision exhaustion", () => {
    expectDomainError(
      () => getNextGrowthRevisionNumber(maximumVersion),
      "LIMIT_EXCEEDED",
    );
  });

  it.each(invalidCounters)(
    "rejects corrupted revision number %j",
    (value) => {
      expectDomainError(
        () => getNextGrowthRevisionNumber(value as number),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("advances revisions without gaps", () => {
    let revision = getInitialGrowthRevisionNumber();

    for (let expected = 2; expected <= 1000; expected++) {
      revision = getNextGrowthRevisionNumber(revision);

      expect(revision).toBe(expected);
    }
  });
});

/* =========================================================
   Projection versions
========================================================= */

describe("Growth projection version advancement", () => {
  it("uses the configured initial projection version", () => {
    expect(
      getInitialGrowthProjectionVersion(),
    ).toBe(GROWTH_INITIAL_PROJECTION_VERSION);

    expect(
      getInitialGrowthProjectionVersion(),
    ).toBe(1);
  });

  it.each([1, 2, 10, 100, 10000])(
    "advances projection version %i exactly once",
    (version) => {
      expect(
        getNextGrowthProjectionVersion(version),
      ).toBe(version + 1);
    },
  );

  it("advances to the maximum supported version", () => {
    expect(
      getNextGrowthProjectionVersion(maximumVersion - 1),
    ).toBe(maximumVersion);
  });

  it("rejects projection version exhaustion", () => {
    expectDomainError(
      () => getNextGrowthProjectionVersion(maximumVersion),
      "LIMIT_EXCEEDED",
    );
  });

  it.each(invalidCounters)(
    "rejects corrupted projection version %j",
    (value) => {
      expectDomainError(
        () => getNextGrowthProjectionVersion(value as number),
        "INTEGRITY_ERROR",
      );
    },
  );
});

/* =========================================================
   Projection mutation resolution
========================================================= */

describe("Growth projection mutation resolution", () => {
  it.each([1, 2, 100, 10000])(
    "advances changed projection %i",
    (version) => {
      expect(
        resolveGrowthProjectionVersion(version, true),
      ).toBe(version + 1);
    },
  );

  it.each([1, 2, 100, 10000])(
    "preserves unchanged projection %i",
    (version) => {
      expect(
        resolveGrowthProjectionVersion(version, false),
      ).toBe(version);
    },
  );

  it("allows a no-op at the maximum version", () => {
    expect(
      resolveGrowthProjectionVersion(
        maximumVersion,
        false,
      ),
    ).toBe(maximumVersion);
  });

  it("rejects a changed projection at the maximum", () => {
    expectDomainError(
      () => resolveGrowthProjectionVersion(
        maximumVersion,
        true,
      ),
      "LIMIT_EXCEEDED",
    );
  });

  it.each(invalidCounters)(
    "rejects corrupted projection %j even for no-ops",
    (value) => {
      expectDomainError(
        () => resolveGrowthProjectionVersion(
          value as number,
          false,
        ),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each([
    undefined,
    null,
    0,
    1,
    "",
    "false",
    "true",
    {},
    [],
  ])("rejects invalid change indicator %j", (value) => {
    expectDomainError(
      () => resolveGrowthProjectionVersion(
        1,
        value as boolean,
      ),
      "INTEGRITY_ERROR",
    );
  });

  it("preserves versions through repeated no-ops", () => {
    let version = 10;

    for (let index = 0; index < 1000; index++) {
      version = resolveGrowthProjectionVersion(
        version,
        false,
      );
    }

    expect(version).toBe(10);
  });

  it("advances only for meaningful changes", () => {
    const changes = [
      true,
      false,
      false,
      true,
      false,
      true,
    ];

    let version = 1;

    for (const changed of changes) {
      version = resolveGrowthProjectionVersion(
        version,
        changed,
      );
    }

    expect(version).toBe(4);
  });
});

/* =========================================================
   Persistence schema compatibility
========================================================= */

describe("Growth counter schema compatibility", () => {
  it.each([
    ...invalidCounters,
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ])("matches persistence schemas for %j", (value) => {
    expect(
      isValidGrowthEventSequence(value),
    ).toBe(
      growthEventSequenceSchema.safeParse(value).success,
    );

    expect(
      isValidGrowthRevisionNumber(value),
    ).toBe(
      growthRevisionNumberSchema.safeParse(value).success,
    );

    expect(
      isValidGrowthProjectionVersion(value),
    ).toBe(
      growthProjectionVersionSchema.safeParse(value).success,
    );
  });

  it("produces valid initial counter values", () => {
    expect(
      growthEventSequenceSchema.safeParse(
        getNextGrowthEventSequence(undefined),
      ).success,
    ).toBe(true);

    expect(
      growthRevisionNumberSchema.safeParse(
        getInitialGrowthRevisionNumber(),
      ).success,
    ).toBe(true);

    expect(
      growthProjectionVersionSchema.safeParse(
        getInitialGrowthProjectionVersion(),
      ).success,
    ).toBe(true);
  });

  it("produces valid maximum counter values", () => {
    expect(
      growthEventSequenceSchema.safeParse(
        getNextGrowthEventSequence(maximumSequence - 1),
      ).success,
    ).toBe(true);

    expect(
      growthRevisionNumberSchema.safeParse(
        getNextGrowthRevisionNumber(maximumVersion - 1),
      ).success,
    ).toBe(true);

    expect(
      growthProjectionVersionSchema.safeParse(
        getNextGrowthProjectionVersion(maximumVersion - 1),
      ).success,
    ).toBe(true);
  });
});
