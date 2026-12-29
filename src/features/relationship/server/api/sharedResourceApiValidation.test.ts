import {
  describe,
  expect,
  it,
} from "vitest";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

function accepts(
  operation: string,
  input: unknown,
): boolean {
  return relationshipApiRequestSchema.safeParse({
    operation,
    input,
  }).success;
}

const getInput = {
  grantId: "grant-1",
};

const listInput = {
  connectionId: "connection-1",
  module: "habits",
  resourceType: "habit",
  limit: 25,
};

const validRequests = [
  ["sharedResource.get", getInput],
  ["sharedResource.list", listInput],
] as const;

describe("shared resource API contracts", () => {
  it.each(validRequests)(
    "accepts valid %s requests",
    (operation, input) => {
      expect(accepts(operation, input)).toBe(true);
    },
  );

  it.each(validRequests)(
    "rejects envelope identity injection for %s",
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

  it.each(
    validRequests.flatMap(([operation, input]) =>
      [
        "actorUserId",
        "ownerUserId",
        "recipientUserId",
        "userId",
        "permissions",
        "capabilities",
        "grantRevision",
        "registry",
        "includeArchived",
        "includePrivate",
        "includeRawContent",
        "bypassAuthorization",
      ].map(
        (field) => [operation, input, field] as const,
      ),
    ),
  )(
    "rejects protected input fields in %s: %j %s",
    (operation, input, field) => {
      expect(
        accepts(operation, {
          ...input,
          [field]: "injected-value",
        }),
      ).toBe(false);
    },
  );
});

describe("shared resource retrieval validation", () => {
  it("requires a grant identifier", () => {
    expect(
      accepts("sharedResource.get", {}),
    ).toBe(false);
  });

  it.each(["", null, 123, {}])(
    "rejects invalid grant identifier %s",
    (grantId) => {
      expect(
        accepts("sharedResource.get", {
          grantId,
        }),
      ).toBe(false);
    },
  );

  it("rejects direct resource retrieval without a grant", () => {
    expect(
      accepts("sharedResource.get", {
        resource: {
          module: "habits",
          resourceType: "habit",
          resourceId: "habit-1",
          ownerUserId: "another-user",
        },
      }),
    ).toBe(false);
  });

  it("rejects resource replacement alongside a grant", () => {
    expect(
      accepts("sharedResource.get", {
        ...getInput,
        resource: {
          module: "habits",
          resourceType: "habit",
          resourceId: "different-habit",
          ownerUserId: "another-user",
        },
      }),
    ).toBe(false);
  });
});

describe("shared resource listing validation", () => {
  it("accepts an unfiltered listing request", () => {
    expect(
      accepts("sharedResource.list", {}),
    ).toBe(true);
  });

  it("applies the default listing limit", () => {
    expect(
      relationshipApiRequestSchema.parse({
        operation: "sharedResource.list",
        input: {},
      }),
    ).toEqual({
      operation: "sharedResource.list",
      input: {
        limit: 25,
      },
    });
  });

  it("accepts the minimum listing limit", () => {
    expect(
      accepts("sharedResource.list", {
        limit: 1,
      }),
    ).toBe(true);
  });

  it("accepts the maximum listing limit", () => {
    expect(
      accepts("sharedResource.list", {
        limit: 50,
      }),
    ).toBe(true);
  });

  it.each([0, -1, 51, 1.5, "25", null])(
    "rejects invalid listing limit %s",
    (limit) => {
      expect(
        accepts("sharedResource.list", {
          limit,
        }),
      ).toBe(false);
    },
  );

  it("preserves connection, module, type and cursor filters", () => {
    const input = {
      ...listInput,
      afterId: "grant-25",
    };

    expect(
      relationshipApiRequestSchema.parse({
        operation: "sharedResource.list",
        input,
      }),
    ).toEqual({
      operation: "sharedResource.list",
      input,
    });
  });

  it("accepts connection-only filtering", () => {
    expect(
      accepts("sharedResource.list", {
        connectionId: "connection-1",
      }),
    ).toBe(true);
  });

  it.each([
    "schedule",
    "habits",
    "goals",
    "growth",
  ])(
    "accepts module filtering for %s",
    (module) => {
      expect(
        accepts("sharedResource.list", {
          module,
        }),
      ).toBe(true);
    },
  );

  it("requires a module when filtering by resource type", () => {
    expect(
      accepts("sharedResource.list", {
        resourceType: "habit",
      }),
    ).toBe(false);
  });

  it("rejects Journal module filtering", () => {
    expect(
      accepts("sharedResource.list", {
        module: "journal",
      }),
    ).toBe(false);
  });

  it("rejects Journal resource filtering", () => {
    expect(
      accepts("sharedResource.list", {
        module: "journal",
        resourceType: "entry",
      }),
    ).toBe(false);
  });

  it("rejects unknown modules", () => {
    expect(
      accepts("sharedResource.list", {
        module: "unknown-module",
      }),
    ).toBe(false);
  });

  it.each(["", null, 123, {}])(
    "rejects invalid continuation cursor %s",
    (afterId) => {
      expect(
        accepts("sharedResource.list", {
          afterId,
        }),
      ).toBe(false);
    },
  );
});
