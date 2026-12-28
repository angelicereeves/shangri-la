import {
  describe,
  expect,
  it,
} from "vitest";

import {
  collaborativeMutationRequestSchema,
  collaborativeMutationContextSchema,
  collaborativeMutationOutcomeSchema,
  collaborativeMutationResultSchema,
} from "@/lib/validation/relationship/collaboration";

import {
  collaborativeOwnerNotificationSchema,
} from "@/lib/validation/relationship/collaborationNotifications";

const now = "2026-12-28T10:00:00.000Z";

const resource = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-a",
  ownerUserId: "owner-a",
};

const request = {
  mutationId: "mutation-a",
  grantId: "grant-a",
  expectedGrantRevision: 1,
  resource,
  operation: "progress.add",
  payload: {
    amount: 10,
  },
};

const context = {
  mutationId: "mutation-a",
  actorUserId: "actor-a",
  ownerUserId: "owner-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,
  resource,
  operation: "progress.add",
  capability: "progress.add",
  occurredAt: now,
};

const change = {
  actionLabel: "Added goal progress",
  resourceTitle: "Learn geography",
  changedFields: ["progress"],
};

const notification = {
  id: "notification-a",
  type: "collaboration.resource.changed",
  recipientUserId: "owner-a",
  actorUserId: "actor-a",
  connectionId: "connection-a",
  mutationId: "mutation-a",
  resource,
  operation: "progress.add",
  change,
  mandatory: true,
  createdAt: now,
  readAt: null,
};

describe("collaborative mutation requests", () => {
  it("accepts valid mutation requests", () => {
    expect(
      collaborativeMutationRequestSchema.parse(
        request,
      ),
    ).toEqual(request);
  });

  it.each([
    { actorUserId: "another-user" },
    { requiredCapability: "details.edit" },
    { skipAuthorization: true },
    { skipNotification: true },
    { transferOwnership: true },
  ])(
    "rejects unauthorized request overrides",
    (override) => {
      expect(
        collaborativeMutationRequestSchema.safeParse({
          ...request,
          ...override,
        }).success,
      ).toBe(false);
    },
  );

  it.each([0, -1, 1.5])(
    "rejects invalid grant revisions",
    (revision) => {
      expect(
        collaborativeMutationRequestSchema.safeParse({
          ...request,
          expectedGrantRevision: revision,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects wildcard operations", () => {
    expect(
      collaborativeMutationRequestSchema.safeParse({
        ...request,
        operation: "*",
      }).success,
    ).toBe(false);
  });
});

describe("trusted collaborative mutation contexts", () => {
  it("preserves distinct actor and owner identities", () => {
    expect(
      collaborativeMutationContextSchema.parse(
        context,
      ),
    ).toEqual(context);
  });

  it("rejects identical actor and owner identities", () => {
    expect(
      collaborativeMutationContextSchema.safeParse({
        ...context,
        actorUserId: context.ownerUserId,
      }).success,
    ).toBe(false);
  });

  it("rejects resource ownership mismatches", () => {
    expect(
      collaborativeMutationContextSchema.safeParse({
        ...context,
        resource: {
          ...resource,
          ownerUserId: "another-owner",
        },
      }).success,
    ).toBe(false);
  });
});

describe("collaborative mutation outcomes", () => {
  it("accepts successful changes", () => {
    expect(
      collaborativeMutationOutcomeSchema.safeParse({
        changed: true,
        change,
      }).success,
    ).toBe(true);
  });

  it("accepts unchanged outcomes", () => {
    expect(
      collaborativeMutationOutcomeSchema.safeParse({
        changed: false,
        change: null,
      }).success,
    ).toBe(true);
  });

  it("rejects changes without change metadata", () => {
    expect(
      collaborativeMutationOutcomeSchema.safeParse({
        changed: true,
        change: null,
      }).success,
    ).toBe(false);
  });

  it("rejects change metadata for unchanged outcomes", () => {
    expect(
      collaborativeMutationOutcomeSchema.safeParse({
        changed: false,
        change,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate changed fields", () => {
    expect(
      collaborativeMutationOutcomeSchema.safeParse({
        changed: true,
        change: {
          ...change,
          changedFields: ["progress", "progress"],
        },
      }).success,
    ).toBe(false);
  });
});

describe("mandatory owner notification results", () => {
  const result = {
    mutationId: "mutation-a",
    resource,
    operation: "progress.add",
    changed: true,
    completedAt: now,
    notificationId: "notification-a",
  };

  it("accepts successful changes with notifications", () => {
    expect(
      collaborativeMutationResultSchema.safeParse(
        result,
      ).success,
    ).toBe(true);
  });

  it("rejects successful changes without notifications", () => {
    expect(
      collaborativeMutationResultSchema.safeParse({
        ...result,
        notificationId: null,
      }).success,
    ).toBe(false);
  });

  it("accepts unchanged results without notifications", () => {
    expect(
      collaborativeMutationResultSchema.safeParse({
        ...result,
        changed: false,
        notificationId: null,
      }).success,
    ).toBe(true);
  });

  it("rejects notifications for unchanged results", () => {
    expect(
      collaborativeMutationResultSchema.safeParse({
        ...result,
        changed: false,
      }).success,
    ).toBe(false);
  });
});

describe("collaborative owner notifications", () => {
  it("accepts valid mandatory owner notifications", () => {
    expect(
      collaborativeOwnerNotificationSchema.parse(
        notification,
      ),
    ).toEqual(notification);
  });

  it("rejects notification delivery to another account", () => {
    expect(
      collaborativeOwnerNotificationSchema.safeParse({
        ...notification,
        recipientUserId: "another-user",
      }).success,
    ).toBe(false);
  });

  it("rejects optional collaborative notifications", () => {
    expect(
      collaborativeOwnerNotificationSchema.safeParse({
        ...notification,
        mandatory: false,
      }).success,
    ).toBe(false);
  });

  it("rejects self-notifications", () => {
    expect(
      collaborativeOwnerNotificationSchema.safeParse({
        ...notification,
        actorUserId: "owner-a",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid read chronology", () => {
    expect(
      collaborativeOwnerNotificationSchema.safeParse({
        ...notification,
        readAt: "2026-12-27T10:00:00.000Z",
      }).success,
    ).toBe(false);
  });
});
