import {
  describe,
  expect,
  it,
} from "vitest";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

const resource = {
  module: "habits",
  resourceType: "habit",
  resourceId: "habit-1",
  ownerUserId: "owner-1",
};

const selection = {
  relationshipId: "relationship-1",
  resource,
  mode: "shared",
  capabilities: [],
};

const revisionInput = {
  grantId: "grant-1",
  expectedRevision: 1,
};

const updateInput = {
  ...revisionInput,
  mode: "shared",
  capabilities: [],
};

function accepts(
  operation: string,
  input: unknown,
): boolean {
  return relationshipApiRequestSchema.safeParse({
    operation,
    input,
  }).success;
}

const validRequests = [
  ["sharing.create", selection],
  ["sharing.update", updateInput],
  ["sharing.revoke", revisionInput],
  ["sharing.reshare", updateInput],
  ["sharing.get", { grantId: "grant-1" }],
  ["sharing.list", {}],
  ["sharing.bulkCreate", { selections: [selection] }],
] as const;

describe("sharing API operation contracts", () => {
  it.each(validRequests)(
    "accepts valid %s requests",
    (operation, input) => {
      expect(accepts(operation, input)).toBe(true);
    },
  );

  it.each(validRequests)(
    "rejects actor injection in %s",
    (operation, input) => {
      expect(
        accepts(operation, {
          ...input,
          actorUserId: "another-user",
        }),
      ).toBe(false);
    },
  );

  it.each(validRequests)(
    "rejects registry injection in %s",
    (operation, input) => {
      expect(
        accepts(operation, {
          ...input,
          registry: {},
        }),
      ).toBe(false);
    },
  );

  it.each(validRequests)(
    "rejects identity injection into the %s envelope",
    (operation, input) => {
      expect(
        relationshipApiRequestSchema.safeParse({
          operation,
          input,
          actorUserId: "another-user",
        }).success,
      ).toBe(false);
    },
  );
});

describe("sharing creation validation", () => {
  it("accepts associated resources without capabilities", () => {
    expect(
      accepts("sharing.create", {
        ...selection,
        mode: "associated",
        capabilities: [],
      }),
    ).toBe(true);
  });

  it("accepts collaborative sharing with explicit capabilities", () => {
    expect(
      accepts("sharing.create", {
        ...selection,
        mode: "collaborative",
        capabilities: ["progress.edit"],
      }),
    ).toBe(true);
  });

  it.each(["associated", "shared"])(
    "rejects capabilities in %s mode",
    (mode) => {
      expect(
        accepts("sharing.create", {
          ...selection,
          mode,
          capabilities: ["progress.edit"],
        }),
      ).toBe(false);
    },
  );

  it("rejects collaborative sharing without capabilities", () => {
    expect(
      accepts("sharing.create", {
        ...selection,
        mode: "collaborative",
        capabilities: [],
      }),
    ).toBe(false);
  });

  it("rejects unknown sharing modes", () => {
    expect(
      accepts("sharing.create", {
        ...selection,
        mode: "unrestricted",
      }),
    ).toBe(false);
  });

  it("rejects Journal resources", () => {
    expect(
      accepts("sharing.create", {
        ...selection,
        resource: {
          ...resource,
          module: "journal",
          resourceType: "entry",
        },
      }),
    ).toBe(false);
  });

  it("rejects injected resource properties", () => {
    expect(
      accepts("sharing.create", {
        ...selection,
        resource: {
          ...resource,
          actorUserId: "another-user",
        },
      }),
    ).toBe(false);
  });

  it.each([
    "recipientUserId",
    "connectionId",
    "grantId",
    "status",
    "revision",
    "createdAt",
    "updatedAt",
    "revokedAt",
  ])("rejects protected grant field %s", (field) => {
    expect(
      accepts("sharing.create", {
        ...selection,
        [field]: "injected-value",
      }),
    ).toBe(false);
  });
});

describe("sharing revision validation", () => {
  const operations = [
    "sharing.update",
    "sharing.revoke",
    "sharing.reshare",
  ];

  function inputFor(operation: string) {
    return operation === "sharing.revoke"
      ? revisionInput
      : updateInput;
  }

  it.each(operations)(
    "requires an expected revision for %s",
    (operation) => {
      const input = inputFor(operation);

      expect(
        accepts(operation, {
          ...input,
          expectedRevision: undefined,
        }),
      ).toBe(false);
    },
  );

  it.each(
    operations.flatMap((operation) =>
      [0, -1, 1.5, "1", null].map(
        (revision) => [operation, revision] as const,
      ),
    ),
  )(
    "rejects invalid revision for %s: %s",
    (operation, revision) => {
      expect(
        accepts(operation, {
          ...inputFor(operation),
          expectedRevision: revision,
        }),
      ).toBe(false);
    },
  );

  it.each(operations)(
    "rejects resource replacement through %s",
    (operation) => {
      expect(
        accepts(operation, {
          ...inputFor(operation),
          resource: {
            ...resource,
            resourceId: "different-resource",
          },
        }),
      ).toBe(false);
    },
  );

  it.each(["sharing.update", "sharing.reshare"])(
    "requires explicit collaborative capabilities for %s",
    (operation) => {
      expect(
        accepts(operation, {
          ...updateInput,
          mode: "collaborative",
          capabilities: [],
        }),
      ).toBe(false);
    },
  );

  it.each(["sharing.update", "sharing.reshare"])(
    "rejects capabilities in shared mode for %s",
    (operation) => {
      expect(
        accepts(operation, {
          ...updateInput,
          mode: "shared",
          capabilities: ["progress.edit"],
        }),
      ).toBe(false);
    },
  );
});

describe("bulk sharing validation", () => {
  function selections(count: number) {
    return Array.from(
      { length: count },
      (_, index) => ({
        ...selection,
        resource: {
          ...resource,
          resourceId: `habit-${index + 1}`,
        },
      }),
    );
  }

  it("accepts the maximum of 25 selections", () => {
    expect(
      accepts("sharing.bulkCreate", {
        selections: selections(25),
      }),
    ).toBe(true);
  });

  it("rejects empty bulk selections", () => {
    expect(
      accepts("sharing.bulkCreate", {
        selections: [],
      }),
    ).toBe(false);
  });

  it("rejects more than 25 selections", () => {
    expect(
      accepts("sharing.bulkCreate", {
        selections: selections(26),
      }),
    ).toBe(false);
  });

  it("rejects duplicate selections", () => {
    expect(
      accepts("sharing.bulkCreate", {
        selections: [selection, selection],
      }),
    ).toBe(false);
  });

  it("rejects a batch containing Journal resources", () => {
    expect(
      accepts("sharing.bulkCreate", {
        selections: [
          selection,
          {
            ...selection,
            resource: {
              ...resource,
              module: "journal",
              resourceType: "entry",
            },
          },
        ],
      }),
    ).toBe(false);
  });

  it("rejects identity injection within a selection", () => {
    expect(
      accepts("sharing.bulkCreate", {
        selections: [
          selection,
          {
            ...selection,
            actorUserId: "another-user",
          },
        ],
      }),
    ).toBe(false);
  });

  it("rejects invalid permissions within a batch", () => {
    expect(
      accepts("sharing.bulkCreate", {
        selections: [
          selection,
          {
            ...selection,
            resource: {
              ...resource,
              resourceId: "habit-2",
            },
            mode: "collaborative",
            capabilities: [],
          },
        ],
      }),
    ).toBe(false);
  });
});

describe("owned sharing grant query validation", () => {
  it("rejects owner overrides when retrieving grants", () => {
    expect(
      accepts("sharing.get", {
        grantId: "grant-1",
        ownerUserId: "another-user",
      }),
    ).toBe(false);
  });

  it("rejects owner overrides when listing grants", () => {
    expect(
      accepts("sharing.list", {
        ownerUserId: "another-user",
      }),
    ).toBe(false);
  });

  it("accepts the maximum listing limit", () => {
    expect(
      accepts("sharing.list", {
        limit: 100,
      }),
    ).toBe(true);
  });

  it.each([0, -1, 101, 1.5, "50"])(
    "rejects invalid listing limit %s",
    (limit) => {
      expect(
        accepts("sharing.list", {
          limit,
        }),
      ).toBe(false);
    },
  );

  it("preserves relationship filtering and pagination", () => {
    const input = {
      relationshipId: "relationship-1",
      afterId: "grant-1",
      limit: 25,
    };

    expect(
      relationshipApiRequestSchema.parse({
        operation: "sharing.list",
        input,
      }),
    ).toEqual({
      operation: "sharing.list",
      input,
    });
  });
});
