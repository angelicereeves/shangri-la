import { describe, expect, it } from "vitest";

import {
  growthPathMutationResultSchema,
  growthPathCreationResultSchema,
  growthPathStepMutationResultSchema,
  growthPathStepCreationResultSchema,
} from "./pathResults";

/* =========================================================
   Test fixtures
========================================================= */

const pathId = "path-123";
const stepId = "step-123";

const pathResult = {
  entityId: pathId,
  version: 3,
  changed: true,
};

const stepResult = {
  entityId: stepId,
  version: 3,
  changed: true,
  pathId,
  pathVersion: 5,
};

const pathCreationResult = {
  ...pathResult,
  version: 1,
};

const stepCreationResult = {
  ...stepResult,
  version: 1,
};

/* =========================================================
   Development path mutation results
========================================================= */

describe("Development path mutation results", () => {
  it("accepts a changed path result", () => {
    expect(
      growthPathMutationResultSchema.parse(pathResult),
    ).toEqual(pathResult);
  });

  it("accepts an unchanged path result", () => {
    const result = {
      ...pathResult,
      changed: false,
    };

    expect(
      growthPathMutationResultSchema.parse(result),
    ).toEqual(result);
  });

  it.each([0, -1, 1.5, "1", null, undefined])(
    "rejects invalid entity version %s",
    (version) => {
      expect(
        growthPathMutationResultSchema.safeParse({
          ...pathResult,
          version,
        }).success,
      ).toBe(false);
    },
  );

  it.each(["", null, undefined, 123, {}, []])(
    "rejects invalid entity identifier %s",
    (entityId) => {
      expect(
        growthPathMutationResultSchema.safeParse({
          ...pathResult,
          entityId,
        }).success,
      ).toBe(false);
    },
  );

  it.each([0, 1, "true", null, undefined])(
    "rejects invalid changed flag %s",
    (changed) => {
      expect(
        growthPathMutationResultSchema.safeParse({
          ...pathResult,
          changed,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "userId",
    "operationId",
    "pathId",
    "pathVersion",
    "unexpected",
  ])(
    "rejects unexpected field %s",
    (field) => {
      expect(
        growthPathMutationResultSchema.safeParse({
          ...pathResult,
          [field]: "unexpected",
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Development path creation results
========================================================= */

describe("Development path creation results", () => {
  it("accepts changed version-one creation", () => {
    expect(
      growthPathCreationResultSchema.parse(
        pathCreationResult,
      ),
    ).toEqual(pathCreationResult);
  });

  it.each([2, 3, 100])(
    "rejects creation at version %s",
    (version) => {
      expect(
        growthPathCreationResultSchema.safeParse({
          ...pathCreationResult,
          version,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects unchanged creation", () => {
    expect(
      growthPathCreationResultSchema.safeParse({
        ...pathCreationResult,
        changed: false,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected parent fields", () => {
    expect(
      growthPathCreationResultSchema.safeParse({
        ...pathCreationResult,
        pathId,
        pathVersion: 1,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Development path step mutation results
========================================================= */

describe("Development path step mutation results", () => {
  it("accepts a changed step result", () => {
    expect(
      growthPathStepMutationResultSchema.parse(
        stepResult,
      ),
    ).toEqual(stepResult);
  });

  it("accepts an unchanged step result", () => {
    const result = {
      ...stepResult,
      changed: false,
    };

    expect(
      growthPathStepMutationResultSchema.parse(result),
    ).toEqual(result);
  });

  it.each([1, 2, 10, 100])(
    "accepts authoritative parent version %s",
    (pathVersion) => {
      const result = {
        ...stepResult,
        pathVersion,
      };

      expect(
        growthPathStepMutationResultSchema.parse(result),
      ).toEqual(result);
    },
  );

  it.each([0, -1, 1.5, "1", null, undefined])(
    "rejects invalid parent version %s",
    (pathVersion) => {
      expect(
        growthPathStepMutationResultSchema.safeParse({
          ...stepResult,
          pathVersion,
        }).success,
      ).toBe(false);
    },
  );

  it.each(["", null, undefined, 123, {}, []])(
    "rejects invalid parent identifier %s",
    (pathId) => {
      expect(
        growthPathStepMutationResultSchema.safeParse({
          ...stepResult,
          pathId,
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "entityId",
    "version",
    "changed",
    "pathId",
    "pathVersion",
  ] as const)(
    "requires field %s",
    (field) => {
      const candidate: Record<string, unknown> = {
        ...stepResult,
      };

      delete candidate[field];

      expect(
        growthPathStepMutationResultSchema.safeParse(
          candidate,
        ).success,
      ).toBe(false);
    },
  );

  it.each([
    "userId",
    "operationId",
    "expectedVersion",
    "expectedPathVersion",
    "unexpected",
  ])(
    "rejects unexpected field %s",
    (field) => {
      expect(
        growthPathStepMutationResultSchema.safeParse({
          ...stepResult,
          [field]: "unexpected",
        }).success,
      ).toBe(false);
    },
  );

  it("rejects a single-entity result", () => {
    expect(
      growthPathStepMutationResultSchema.safeParse(
        pathResult,
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Development path step creation results
========================================================= */

describe("Development path step creation results", () => {
  it("accepts changed version-one step creation", () => {
    expect(
      growthPathStepCreationResultSchema.parse(
        stepCreationResult,
      ),
    ).toEqual(stepCreationResult);
  });

  it.each([1, 2, 5, 100])(
    "accepts resulting parent version %s",
    (pathVersion) => {
      const result = {
        ...stepCreationResult,
        pathVersion,
      };

      expect(
        growthPathStepCreationResultSchema.parse(result),
      ).toEqual(result);
    },
  );

  it.each([2, 3, 100])(
    "rejects step creation at version %s",
    (version) => {
      expect(
        growthPathStepCreationResultSchema.safeParse({
          ...stepCreationResult,
          version,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects unchanged step creation", () => {
    expect(
      growthPathStepCreationResultSchema.safeParse({
        ...stepCreationResult,
        changed: false,
      }).success,
    ).toBe(false);
  });

  it("rejects missing parent identifier", () => {
    expect(
      growthPathStepCreationResultSchema.safeParse({
        ...stepCreationResult,
        pathId: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects missing parent version", () => {
    expect(
      growthPathStepCreationResultSchema.safeParse({
        ...stepCreationResult,
        pathVersion: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected fields", () => {
    expect(
      growthPathStepCreationResultSchema.safeParse({
        ...stepCreationResult,
        unexpected: true,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Result contract isolation
========================================================= */

describe("Development path result contract isolation", () => {
  it("rejects step results as path mutation results", () => {
    expect(
      growthPathMutationResultSchema.safeParse(
        stepResult,
      ).success,
    ).toBe(false);
  });

  it("rejects path results as step mutation results", () => {
    expect(
      growthPathStepMutationResultSchema.safeParse(
        pathResult,
      ).success,
    ).toBe(false);
  });

  it("rejects step creation as path creation", () => {
    expect(
      growthPathCreationResultSchema.safeParse(
        stepCreationResult,
      ).success,
    ).toBe(false);
  });

  it("rejects path creation as step creation", () => {
    expect(
      growthPathStepCreationResultSchema.safeParse(
        pathCreationResult,
      ).success,
    ).toBe(false);
  });
});
