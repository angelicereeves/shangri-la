import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  resolveGrowthPathMutationVersion,
  resolveGrowthPathStepCreationVersions,
  resolveGrowthPathStepMutationVersions,
} from "./pathMutationVersions";

/* =========================================================
   Fixtures
========================================================= */

const PATH_VERSION = 7;
const STEP_VERSION = 3;
const MAX_VERSION = Number.MAX_SAFE_INTEGER;

const PATH_INPUT = {
  currentVersion: PATH_VERSION,
  expectedVersion: PATH_VERSION,
  changed: true,
};

const CREATION_INPUT = {
  currentPathVersion: PATH_VERSION,
  expectedPathVersion: PATH_VERSION,
};

const STEP_INPUT = {
  currentPathVersion: PATH_VERSION,
  expectedPathVersion: PATH_VERSION,
  currentStepVersion: STEP_VERSION,
  expectedStepVersion: STEP_VERSION,
  pathChanged: false,
  stepChanged: true,
};

const INVALID_VERSIONS = [
  0,
  -1,
  1.5,
  MAX_VERSION + 1,
  NaN,
  Infinity,
  -Infinity,
  "1",
  null,
  undefined,
  true,
  {},
];

const INVALID_INDICATORS = [
  0,
  1,
  "true",
  "false",
  null,
  undefined,
  {},
  [],
];

function expectError(
  operation: () => unknown,
  code: string,
): void {
  expect(operation).toThrow(
    expect.objectContaining({ code }),
  );
}

/* =========================================================
   Standalone path version resolution
========================================================= */

describe("Development path standalone version resolution", () => {
  it.each([
    1,
    2,
    7,
    100,
    MAX_VERSION - 1,
  ])(
    "advances version %s exactly once",
    (version) => {
      expect(
        resolveGrowthPathMutationVersion({
          currentVersion: version,
          expectedVersion: version,
          changed: true,
        }),
      ).toStrictEqual({
        pathVersion: version + 1,
        pathChanged: true,
      });
    },
  );

  it.each([
    1,
    2,
    7,
    100,
    MAX_VERSION - 1,
    MAX_VERSION,
  ])(
    "preserves version %s for a no-op",
    (version) => {
      expect(
        resolveGrowthPathMutationVersion({
          currentVersion: version,
          expectedVersion: version,
          changed: false,
        }),
      ).toStrictEqual({
        pathVersion: version,
        pathChanged: false,
      });
    },
  );

  describe.each([false, true])(
    "changed=%s",
    (changed) => {
      it.each([1, 6, 8, 100])(
        "rejects mismatched expected version %s",
        (expectedVersion) => {
          expectError(
            () =>
              resolveGrowthPathMutationVersion({
                ...PATH_INPUT,
                expectedVersion,
                changed,
              }),
            "VERSION_CONFLICT",
          );
        },
      );
    },
  );

  it("rejects advancement at maximum version", () => {
    expectError(
      () =>
        resolveGrowthPathMutationVersion({
          currentVersion: MAX_VERSION,
          expectedVersion: MAX_VERSION,
          changed: true,
        }),
      "LIMIT_EXCEEDED",
    );
  });

  it.each(INVALID_VERSIONS)(
    "rejects invalid stored version %j",
    (version) => {
      expectError(
        () =>
          resolveGrowthPathMutationVersion({
            ...PATH_INPUT,
            currentVersion: version as number,
          }),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each(INVALID_VERSIONS)(
    "rejects invalid expected version %j",
    (version) => {
      expectError(
        () =>
          resolveGrowthPathMutationVersion({
            ...PATH_INPUT,
            expectedVersion: version as number,
          }),
        "VALIDATION_FAILED",
      );
    },
  );

  it.each(INVALID_INDICATORS)(
    "rejects invalid change indicator %j",
    (changed) => {
      expectError(
        () =>
          resolveGrowthPathMutationVersion({
            ...PATH_INPUT,
            changed: changed as boolean,
          }),
        "INTEGRITY_ERROR",
      );
    },
  );

  it("does not mutate the supplied input", () => {
    const input = Object.freeze({
      ...PATH_INPUT,
    });

    resolveGrowthPathMutationVersion(input);

    expect(input).toStrictEqual(PATH_INPUT);
  });
});

/* =========================================================
   Step creation version resolution
========================================================= */

describe("Development path step creation versions", () => {
  it.each([
    1,
    2,
    7,
    100,
    MAX_VERSION - 1,
  ])(
    "advances parent version %s and initializes the step",
    (version) => {
      expect(
        resolveGrowthPathStepCreationVersions({
          currentPathVersion: version,
          expectedPathVersion: version,
        }),
      ).toStrictEqual({
        pathVersion: version + 1,
        pathChanged: true,
        stepVersion: 1,
        stepChanged: true,
        changed: true,
      });
    },
  );

  it.each([1, 6, 8, 100])(
    "rejects mismatched parent version %s",
    (expectedPathVersion) => {
      expectError(
        () =>
          resolveGrowthPathStepCreationVersions({
            ...CREATION_INPUT,
            expectedPathVersion,
          }),
        "VERSION_CONFLICT",
      );
    },
  );

  it("rejects creation at maximum parent version", () => {
    expectError(
      () =>
        resolveGrowthPathStepCreationVersions({
          currentPathVersion: MAX_VERSION,
          expectedPathVersion: MAX_VERSION,
        }),
      "LIMIT_EXCEEDED",
    );
  });

  it.each(INVALID_VERSIONS)(
    "rejects invalid stored parent version %j",
    (version) => {
      expectError(
        () =>
          resolveGrowthPathStepCreationVersions({
            ...CREATION_INPUT,
            currentPathVersion: version as number,
          }),
        "INTEGRITY_ERROR",
      );
    },
  );

  it.each(INVALID_VERSIONS)(
    "rejects invalid expected parent version %j",
    (version) => {
      expectError(
        () =>
          resolveGrowthPathStepCreationVersions({
            ...CREATION_INPUT,
            expectedPathVersion: version as number,
          }),
        "VALIDATION_FAILED",
      );
    },
  );

  it("does not mutate the supplied input", () => {
    const input = Object.freeze({
      ...CREATION_INPUT,
    });

    resolveGrowthPathStepCreationVersions(input);

    expect(input).toStrictEqual(CREATION_INPUT);
  });
});

/* =========================================================
   Existing step aggregate change matrix
========================================================= */

describe("Development path existing step aggregate versions", () => {
  const versions = [
    1,
    2,
    7,
    MAX_VERSION - 1,
  ];

  describe.each([false, true])(
    "parent domain changed=%s",
    (pathChanged) => {
      describe.each([false, true])(
        "step changed=%s",
        (stepChanged) => {
          describe.each(versions)(
            "parent version %s",
            (pathVersion) => {
              it.each(versions)(
                "resolves step version %s",
                (stepVersion) => {
                  const aggregateChanged =
                    pathChanged || stepChanged;

                  expect(
                    resolveGrowthPathStepMutationVersions({
                      currentPathVersion: pathVersion,
                      expectedPathVersion: pathVersion,
                      currentStepVersion: stepVersion,
                      expectedStepVersion: stepVersion,
                      pathChanged,
                      stepChanged,
                    }),
                  ).toStrictEqual({
                    pathVersion:
                      pathVersion +
                      Number(aggregateChanged),

                    pathChanged: aggregateChanged,

                    stepVersion:
                      stepVersion +
                      Number(stepChanged),

                    stepChanged,
                    changed: aggregateChanged,
                  });
                },
              );
            },
          );
        },
      );
    },
  );
});

/* =========================================================
   Dual-version optimistic concurrency
========================================================= */

describe("Development path aggregate concurrency matrix", () => {
  describe.each([false, true])(
    "parent domain changed=%s",
    (pathChanged) => {
      describe.each([false, true])(
        "step changed=%s",
        (stepChanged) => {
          describe.each([6, 7, 8])(
            "expected parent version %s",
            (expectedPathVersion) => {
              it.each([2, 3, 4])(
                "evaluates expected step version %s",
                (expectedStepVersion) => {
                  const input = {
                    ...STEP_INPUT,
                    expectedPathVersion,
                    expectedStepVersion,
                    pathChanged,
                    stepChanged,
                  };

                  if (
                    expectedPathVersion !== PATH_VERSION ||
                    expectedStepVersion !== STEP_VERSION
                  ) {
                    expectError(
                      () =>
                        resolveGrowthPathStepMutationVersions(
                          input,
                        ),
                      "VERSION_CONFLICT",
                    );

                    return;
                  }

                  const aggregateChanged =
                    pathChanged || stepChanged;

                  expect(
                    resolveGrowthPathStepMutationVersions(
                      input,
                    ),
                  ).toStrictEqual({
                    pathVersion:
                      PATH_VERSION +
                      Number(aggregateChanged),

                    pathChanged: aggregateChanged,

                    stepVersion:
                      STEP_VERSION +
                      Number(stepChanged),

                    stepChanged,
                    changed: aggregateChanged,
                  });
                },
              );
            },
          );
        },
      );
    },
  );
});

/* =========================================================
   Aggregate version exhaustion
========================================================= */

describe("Development path aggregate version exhaustion", () => {
  const versions = [
    1,
    MAX_VERSION - 1,
    MAX_VERSION,
  ];

  describe.each([false, true])(
    "parent domain changed=%s",
    (pathChanged) => {
      describe.each([false, true])(
        "step changed=%s",
        (stepChanged) => {
          describe.each(versions)(
            "parent version %s",
            (pathVersion) => {
              it.each(versions)(
                "evaluates step version %s",
                (stepVersion) => {
                  const aggregateChanged =
                    pathChanged || stepChanged;

                  const input = {
                    currentPathVersion: pathVersion,
                    expectedPathVersion: pathVersion,
                    currentStepVersion: stepVersion,
                    expectedStepVersion: stepVersion,
                    pathChanged,
                    stepChanged,
                  };

                  const exhausted =
                    (
                      aggregateChanged &&
                      pathVersion === MAX_VERSION
                    ) ||
                    (
                      stepChanged &&
                      stepVersion === MAX_VERSION
                    );

                  if (exhausted) {
                    expectError(
                      () =>
                        resolveGrowthPathStepMutationVersions(
                          input,
                        ),
                      "LIMIT_EXCEEDED",
                    );

                    return;
                  }

                  expect(
                    resolveGrowthPathStepMutationVersions(
                      input,
                    ),
                  ).toStrictEqual({
                    pathVersion:
                      pathVersion +
                      Number(aggregateChanged),

                    pathChanged: aggregateChanged,

                    stepVersion:
                      stepVersion +
                      Number(stepChanged),

                    stepChanged,
                    changed: aggregateChanged,
                  });
                },
              );
            },
          );
        },
      );
    },
  );
});

/* =========================================================
   Invalid aggregate version inputs
========================================================= */

describe("Development path invalid aggregate versions", () => {
  const fields = [
    {
      field: "currentPathVersion",
      code: "INTEGRITY_ERROR",
    },
    {
      field: "expectedPathVersion",
      code: "VALIDATION_FAILED",
    },
    {
      field: "currentStepVersion",
      code: "INTEGRITY_ERROR",
    },
    {
      field: "expectedStepVersion",
      code: "VALIDATION_FAILED",
    },
  ] as const;

  describe.each(fields)(
    "$field",
    ({ field, code }) => {
      it.each(INVALID_VERSIONS)(
        "rejects invalid value %j",
        (version) => {
          expectError(
            () =>
              resolveGrowthPathStepMutationVersions({
                ...STEP_INPUT,
                [field]: version as number,
              }),
            code,
          );
        },
      );
    },
  );

  describe.each([
    "pathChanged",
    "stepChanged",
  ] as const)(
    "%s",
    (field) => {
      it.each(INVALID_INDICATORS)(
        "rejects invalid indicator %j",
        (value) => {
          expectError(
            () =>
              resolveGrowthPathStepMutationVersions({
                ...STEP_INPUT,
                [field]: value as boolean,
              }),
            "INTEGRITY_ERROR",
          );
        },
      );
    },
  );
});

/* =========================================================
   Deterministic error precedence
========================================================= */

describe("Development path aggregate version error precedence", () => {
  it("prioritizes parent integrity over invalid expected versions", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          currentPathVersion: 0,
          expectedPathVersion: 0,
        }),
      "INTEGRITY_ERROR",
    );
  });

  it("prioritizes invalid expected parent versions over step integrity", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          expectedPathVersion: 0,
          currentStepVersion: 0,
        }),
      "VALIDATION_FAILED",
    );
  });

  it("prioritizes parent conflicts over step integrity", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          expectedPathVersion: PATH_VERSION + 1,
          currentStepVersion: 0,
        }),
      "VERSION_CONFLICT",
    );
  });

  it("prioritizes step integrity over parent exhaustion", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          currentPathVersion: MAX_VERSION,
          expectedPathVersion: MAX_VERSION,
          currentStepVersion: 0,
        }),
      "INTEGRITY_ERROR",
    );
  });

  it("prioritizes invalid expected step versions over parent exhaustion", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          currentPathVersion: MAX_VERSION,
          expectedPathVersion: MAX_VERSION,
          expectedStepVersion: 0,
        }),
      "VALIDATION_FAILED",
    );
  });

  it("prioritizes step conflicts over parent exhaustion", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          currentPathVersion: MAX_VERSION,
          expectedPathVersion: MAX_VERSION,
          expectedStepVersion: STEP_VERSION + 1,
        }),
      "VERSION_CONFLICT",
    );
  });

  it("prioritizes parent conflicts over step exhaustion", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          expectedPathVersion: PATH_VERSION + 1,
          currentStepVersion: MAX_VERSION,
          expectedStepVersion: MAX_VERSION,
        }),
      "VERSION_CONFLICT",
    );
  });

  it("prioritizes concurrency conflicts over malformed indicators", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          expectedStepVersion: STEP_VERSION + 1,
          pathChanged: null as unknown as boolean,
        }),
      "VERSION_CONFLICT",
    );
  });

  it("prioritizes malformed indicators over version exhaustion", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          ...STEP_INPUT,
          currentPathVersion: MAX_VERSION,
          expectedPathVersion: MAX_VERSION,
          pathChanged: null as unknown as boolean,
        }),
      "INTEGRITY_ERROR",
    );
  });

  it("rejects stale no-ops at maximum versions", () => {
    expectError(
      () =>
        resolveGrowthPathStepMutationVersions({
          currentPathVersion: MAX_VERSION,
          expectedPathVersion: MAX_VERSION,
          currentStepVersion: MAX_VERSION,
          expectedStepVersion: MAX_VERSION - 1,
          pathChanged: false,
          stepChanged: false,
        }),
      "VERSION_CONFLICT",
    );
  });
});

/* =========================================================
   Determinism and input isolation
========================================================= */

describe("Development path version resolution isolation", () => {
  it("does not mutate aggregate input", () => {
    const input = Object.freeze({
      ...STEP_INPUT,
    });

    resolveGrowthPathStepMutationVersions(input);

    expect(input).toStrictEqual(STEP_INPUT);
  });

  it("does not mutate rejected aggregate input", () => {
    const input = Object.freeze({
      ...STEP_INPUT,
      currentStepVersion: MAX_VERSION,
      expectedStepVersion: MAX_VERSION,
    });

    const original = structuredClone(input);

    expectError(
      () =>
        resolveGrowthPathStepMutationVersions(input),
      "LIMIT_EXCEEDED",
    );

    expect(input).toStrictEqual(original);
  });

  it("produces deterministic results for repeated inputs", () => {
    const first =
      resolveGrowthPathStepMutationVersions(STEP_INPUT);

    const second =
      resolveGrowthPathStepMutationVersions(STEP_INPUT);

    expect(first).toStrictEqual(second);
  });

  it("returns independent result objects", () => {
    const first =
      resolveGrowthPathStepMutationVersions(STEP_INPUT);

    const second =
      resolveGrowthPathStepMutationVersions(STEP_INPUT);

    expect(first).not.toBe(second);

    expect(first).toStrictEqual(second);
  });

  it("does not accumulate version advancement across repeated calls", () => {
    for (let index = 0; index < 100; index++) {
      expect(
        resolveGrowthPathStepMutationVersions(STEP_INPUT),
      ).toStrictEqual({
        pathVersion: PATH_VERSION + 1,
        pathChanged: true,
        stepVersion: STEP_VERSION + 1,
        stepChanged: true,
        changed: true,
      });
    }
  });
});
