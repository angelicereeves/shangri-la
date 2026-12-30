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

const input = {
  mutationId: "mutation-1",
  grantId: "grant-1",
  expectedGrantRevision: 1,
  resource,
  operation: "habit.update",
  payload: {},
};

function accepts(value: unknown): boolean {
  return relationshipApiRequestSchema.safeParse({
    operation: "collaboration.execute",
    input: value,
  }).success;
}

describe("collaborative mutation API contract", () => {
  it("accepts a structurally valid mutation request", () => {
    expect(accepts(input)).toBe(true);
  });

  it("preserves the original mutation request", () => {
    expect(
      relationshipApiRequestSchema.parse({
        operation: "collaboration.execute",
        input,
      }),
    ).toEqual({
      operation: "collaboration.execute",
      input,
    });
  });

  it.each([
    "mutationId",
    "grantId",
    "expectedGrantRevision",
    "resource",
    "operation",
    "payload",
  ])("requires the %s field", (field) => {
    expect(
      accepts({
        ...input,
        [field]: undefined,
      }),
    ).toBe(false);
  });

  it.each([
    "actorUserId",
    "ownerUserId",
    "recipientUserId",
    "userId",
    "permissions",
    "capabilities",
    "requiredCapability",
    "connectionId",
    "registry",
    "resources",
    "operations",
    "authorization",
    "bypassAuthorization",
    "skipRevisionCheck",
    "skipNotification",
    "receipt",
    "changed",
    "completedAt",
    "notificationId",
  ])("rejects protected request field %s", (field) => {
    expect(
      accepts({
        ...input,
        [field]: "injected-value",
      }),
    ).toBe(false);
  });

  it.each([
    "actorUserId",
    "userId",
    "authorization",
    "registry",
  ])("rejects envelope injection of %s", (field) => {
    expect(
      relationshipApiRequestSchema.safeParse({
        operation: "collaboration.execute",
        input,
        [field]: "injected-value",
      }).success,
    ).toBe(false);
  });
});

describe("collaborative mutation identity validation", () => {
  it.each(["mutationId", "grantId"])(
    "rejects invalid %s values",
    (field) => {
      for (const value of ["", null, 123, {}]) {
        expect(
          accepts({
            ...input,
            [field]: value,
          }),
        ).toBe(false);
      }
    },
  );

  it.each([
    0,
    -1,
    1.5,
    "1",
    null,
  ])("rejects invalid grant revision %s", (revision) => {
    expect(
      accepts({
        ...input,
        expectedGrantRevision: revision,
      }),
    ).toBe(false);
  });

  it("preserves a positive expected grant revision", () => {
    const request = {
      ...input,
      expectedGrantRevision: 42,
    };

    expect(
      relationshipApiRequestSchema.parse({
        operation: "collaboration.execute",
        input: request,
      }),
    ).toEqual({
      operation: "collaboration.execute",
      input: request,
    });
  });

  it("preserves the original mutation identifier", () => {
    const request = {
      ...input,
      mutationId: "retry-mutation-123",
    };

    expect(
      relationshipApiRequestSchema.parse({
        operation: "collaboration.execute",
        input: request,
      }),
    ).toEqual({
      operation: "collaboration.execute",
      input: request,
    });
  });
});

describe("collaborative resource reference validation", () => {
  it.each([
    "module",
    "resourceType",
    "resourceId",
    "ownerUserId",
  ])("requires resource field %s", (field) => {
    expect(
      accepts({
        ...input,
        resource: {
          ...resource,
          [field]: undefined,
        },
      }),
    ).toBe(false);
  });

  it.each([
    "actorUserId",
    "recipientUserId",
    "grantId",
    "permissions",
    "capabilities",
    "requiredCapability",
  ])("rejects injected resource field %s", (field) => {
    expect(
      accepts({
        ...input,
        resource: {
          ...resource,
          [field]: "injected-value",
        },
      }),
    ).toBe(false);
  });

  it("rejects Journal collaboration", () => {
    expect(
      accepts({
        ...input,
        resource: {
          ...resource,
          module: "journal",
          resourceType: "entry",
        },
      }),
    ).toBe(false);
  });

  it("rejects unknown resource modules", () => {
    expect(
      accepts({
        ...input,
        resource: {
          ...resource,
          module: "unknown-module",
        },
      }),
    ).toBe(false);
  });

  it("rejects an empty resource identifier", () => {
    expect(
      accepts({
        ...input,
        resource: {
          ...resource,
          resourceId: "",
        },
      }),
    ).toBe(false);
  });

  it("rejects an empty resource owner identifier", () => {
    expect(
      accepts({
        ...input,
        resource: {
          ...resource,
          ownerUserId: "",
        },
      }),
    ).toBe(false);
  });
});

describe("collaborative operation validation", () => {
  it.each(["", null, 123, {}])(
    "rejects invalid operation identifier %s",
    (operation) => {
      expect(
        accepts({
          ...input,
          operation,
        }),
      ).toBe(false);
    },
  );

  it("preserves operation-specific payloads", () => {
    const request = {
      ...input,
      payload: {
        title: "Updated title",
        description: "Updated description",
      },
    };

    expect(
      relationshipApiRequestSchema.parse({
        operation: "collaboration.execute",
        input: request,
      }),
    ).toEqual({
      operation: "collaboration.execute",
      input: request,
    });
  });
});
