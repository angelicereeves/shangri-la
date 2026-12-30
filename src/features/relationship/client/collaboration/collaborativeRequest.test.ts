import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
  type CollaborativeMutationDraft,
} from "./collaborativeRequest";

const target: CollaborativeMutationTarget = {
  grantId: "grant-1",
  expectedGrantRevision: 3,
  resource: {
    module: "schedule",
    resourceType: "daily-record",
    resourceId: "record-1",
    ownerUserId: "owner-1",
  },
};

const draft: CollaborativeMutationDraft = {
  operation: "progress.update",
  payload: {
    occurrenceId: "occurrence-1",
    status: "completed",
  },
};

describe("createCollaborativeRequest", () => {
  it("creates the complete collaborative request", () => {
    expect(
      createCollaborativeRequest(
        target,
        draft,
        "mutation-1",
      ),
    ).toEqual({
      operation: "collaboration.execute",
      input: {
        mutationId: "mutation-1",
        grantId: "grant-1",
        expectedGrantRevision: 3,
        resource: target.resource,
        operation: draft.operation,
        payload: draft.payload,
      },
    });
  });

  it("preserves the supplied mutation identifier", () => {
    const request = createCollaborativeRequest(
      target,
      draft,
      "stable-mutation-id",
    );

    expect(request.input.mutationId).toBe(
      "stable-mutation-id",
    );
  });

  it("constructs equivalent requests for identical inputs", () => {
    expect(
      createCollaborativeRequest(
        target,
        draft,
        "mutation-1",
      ),
    ).toEqual(
      createCollaborativeRequest(
        target,
        draft,
        "mutation-1",
      ),
    );
  });

  it.each([
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    NaN,
    Infinity,
  ])("rejects invalid grant revision %s", (revision) => {
    expect(() =>
      createCollaborativeRequest(
        {
          ...target,
          expectedGrantRevision: revision,
        },
        draft,
        "mutation-1",
      ),
    ).toThrow();
  });

  it("rejects an empty mutation identifier", () => {
    expect(() =>
      createCollaborativeRequest(
        target,
        draft,
        "",
      ),
    ).toThrow();
  });

  it("rejects an empty grant identifier", () => {
    expect(() =>
      createCollaborativeRequest(
        {
          ...target,
          grantId: "",
        },
        draft,
        "mutation-1",
      ),
    ).toThrow();
  });

  it("rejects an empty resource identifier", () => {
    expect(() =>
      createCollaborativeRequest(
        {
          ...target,
          resource: {
            ...target.resource,
            resourceId: "",
          },
        },
        draft,
        "mutation-1",
      ),
    ).toThrow();
  });

  it("rejects an empty owner identifier", () => {
    expect(() =>
      createCollaborativeRequest(
        {
          ...target,
          resource: {
            ...target.resource,
            ownerUserId: "",
          },
        },
        draft,
        "mutation-1",
      ),
    ).toThrow();
  });

  it("rejects an empty operation", () => {
    expect(() =>
      createCollaborativeRequest(
        target,
        {
          ...draft,
          operation: "",
        },
        "mutation-1",
      ),
    ).toThrow();
  });

  it("preserves operation-specific payload fields", () => {
    const payload = {
      occurrenceId: "occurrence-1",
      status: "partially-completed",
      completionPercentage: 45,
    };

    const request = createCollaborativeRequest(
      target,
      {
        operation: "progress.update",
        payload,
      },
      "mutation-1",
    );

    expect(request.input.payload).toEqual(payload);
  });
});
