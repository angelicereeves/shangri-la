import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock(
  "@/lib/firebase/relationshipAdminReferences",
  () => ({
    collaborativeActivityAdminRef:
      vi.fn((owner: string, id: string) => ({
        owner,
        id,
      })),
  }),
);

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  CollaborativeMutationContext,
  CollaborativeChangeSummary,
} from "@/types/relationship/collaboration";

import {
  buildCollaborativeActivity,
  parseStoredCollaborativeActivity,
} from "./collaborativeActivityPolicy";

import {
  persistCollaborativeActivity,
} from "./collaborativeActivityPersistence";

import {
  createCollaborativeActivityId,
  createCollaborativeReceiptId,
  createCollaborativeNotificationId,
} from "./mutationIdentity";

const context: CollaborativeMutationContext = {
  mutationId: "mutation-a",
  actorUserId: "actor-a",
  ownerUserId: "owner-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 2,

  resource: {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: "owner-a",
  },

  operation: "progress.record",
  capability: "progress.add",
  occurredAt: "2026-12-28T10:00:00.000Z",
};

const change: CollaborativeChangeSummary = {
  actionLabel: "Added progress",
  resourceTitle: "Learn geography",
  changedFields: ["progress"],
};

function createActivity() {
  return buildCollaborativeActivity(
    context,
    change,
  );
}

describe("collaborative activity attribution", () => {
  it("preserves original ownership", () => {
    const activity = createActivity();

    expect(activity.ownerUserId)
      .toBe(context.ownerUserId);

    expect(activity.resource.ownerUserId)
      .toBe(context.ownerUserId);
  });

  it("preserves the modifying actor", () => {
    expect(createActivity().actorUserId)
      .toBe(context.actorUserId);
  });

  it("preserves the authorization context", () => {
    const activity = createActivity();

    expect(activity.connectionId)
      .toBe(context.connectionId);

    expect(activity.grantId)
      .toBe(context.grantId);

    expect(activity.grantRevision)
      .toBe(context.grantRevision);

    expect(activity.capability)
      .toBe(context.capability);
  });

  it("preserves operation and change metadata", () => {
    const activity = createActivity();

    expect(activity.operation)
      .toBe(context.operation);

    expect(activity.change)
      .toEqual(change);

    expect(activity.occurredAt)
      .toBe(context.occurredAt);
  });

  it("links the activity to the canonical receipt", () => {
    expect(createActivity().receiptId)
      .toBe(
        createCollaborativeReceiptId(
          context.actorUserId,
          context.mutationId,
        ),
      );
  });

  it("links the activity to the owner notification", () => {
    expect(createActivity().notificationId)
      .toBe(
        createCollaborativeNotificationId(
          context.ownerUserId,
          context.actorUserId,
          context.mutationId,
        ),
      );
  });

  it("uses deterministic activity identifiers", () => {
    expect(createActivity().id)
      .toBe(
        createCollaborativeActivityId(
          context.actorUserId,
          context.mutationId,
        ),
      );
  });

  it("isolates activity identifiers between actors", () => {
    expect(
      createCollaborativeActivityId(
        "actor-a",
        "mutation-a",
      ),
    ).not.toBe(
      createCollaborativeActivityId(
        "actor-b",
        "mutation-a",
      ),
    );
  });

  it("separates activity and receipt identifiers", () => {
    const activity = createActivity();

    expect(activity.id)
      .not.toBe(activity.receiptId);
  });

  it("does not retain raw mutation payloads", () => {
    const activity = createActivity();

    expect(activity).not.toHaveProperty("payload");
    expect(activity).not.toHaveProperty("previousValue");
    expect(activity).not.toHaveProperty("nextValue");
  });
});

describe("collaborative activity integrity", () => {
  it("accepts valid stored activity", () => {
    const activity = createActivity();

    expect(
      parseStoredCollaborativeActivity(
        activity,
        context.ownerUserId,
        activity.id,
      ),
    ).toEqual(activity);
  });

  it("rejects incorrect owner paths", () => {
    const activity = createActivity();

    expect(() =>
      parseStoredCollaborativeActivity(
        activity,
        "another-owner",
        activity.id,
      ),
    ).toThrow(
      "Collaborative activity identity mismatch",
    );
  });

  it("rejects incorrect activity paths", () => {
    expect(() =>
      parseStoredCollaborativeActivity(
        createActivity(),
        context.ownerUserId,
        "incorrect-id",
      ),
    ).toThrow(
      "Collaborative activity identity mismatch",
    );
  });

  it.each([
    "id",
    "receiptId",
    "notificationId",
  ])(
    "rejects noncanonical identifiers: %s",
    (field) => {
      const activity = createActivity();

      expect(() =>
        parseStoredCollaborativeActivity(
          {
            ...activity,
            [field]: "a".repeat(64),
          },
          context.ownerUserId,
          activity.id,
        ),
      ).toThrow(
        "Collaborative activity identity mismatch",
      );
    },
  );

  it("rejects mismatched resource ownership", () => {
    const activity = createActivity();

    expect(() =>
      parseStoredCollaborativeActivity(
        {
          ...activity,

          resource: {
            ...activity.resource,
            ownerUserId: "another-owner",
          },
        },
        context.ownerUserId,
        activity.id,
      ),
    ).toThrow(
      "Invalid collaborative activity record",
    );
  });
});

describe("collaborative activity persistence", () => {
  it("creates immutable activity within the supplied transaction", () => {
    const create = vi.fn();

    const transaction = {
      create,
    } as unknown as Transaction;

    const activity = createActivity();

    persistCollaborativeActivity(
      transaction,
      activity,
    );

    expect(create).toHaveBeenCalledTimes(1);

    expect(create).toHaveBeenCalledWith(
      {
        owner: context.ownerUserId,
        id: activity.id,
      },
      activity,
    );
  });

  it("rejects invalid activity before writing", () => {
    const create = vi.fn();

    const transaction = {
      create,
    } as unknown as Transaction;

    expect(() =>
      persistCollaborativeActivity(
        transaction,
        {
          ...createActivity(),
          receiptId: "a".repeat(64),
        },
      ),
    ).toThrow(
      "Collaborative activity identity mismatch",
    );

    expect(create).not.toHaveBeenCalled();
  });
});
