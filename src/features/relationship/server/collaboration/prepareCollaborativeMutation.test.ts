import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import type {
  CollaborativeOperationRegistry,
} from "./collaborativeOperationRegistry";

import {
  prepareCollaborativeMutation,
} from "./prepareCollaborativeMutation";

const BASE_CONTEXT: CollaborativeMutationContext = {
  mutationId: "mutation-a",
  actorUserId: "actor-a",
  ownerUserId: "owner-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,
  resource: {
    module: "growth",
    resourceType: "skill",
    resourceId: "skill-a",
    ownerUserId: "owner-a",
  },
  operation: "configuration.edit",
  capability: "configuration.edit",
  occurredAt: "2026-12-29T10:00:00.000Z",
};

const PAYLOAD = {
  expectedVersion: 1,
  updates: {
    title: "Updated title",
  },
};

const CHANGE = {
  actionLabel: "Updated presentation",
  resourceTitle: "Updated title",
  changedFields: ["title"],
};

function createFixture(
  context: CollaborativeMutationContext =
    BASE_CONTEXT,
) {
  const transaction = {} as Transaction;

  const apply = vi.fn();
  const persistReceipt = vi.fn();

  const prepared = {
    outcome: {
      changed: true,
      change: CHANGE,
    },
    apply,
    persistReceipt,
  };

  const validatePayload =
    vi.fn().mockReturnValue(PAYLOAD);

  const prepareMutation =
    vi.fn().mockResolvedValue(prepared);

  const resolveOperation =
    vi.fn().mockReturnValue({
      definition: {
        module: context.resource.module,
        resourceType:
          context.resource.resourceType,
        operation: context.operation,
        requiredCapability:
          context.capability,
      },
      validatePayload,
      prepareMutation,
    });

  const registry = {
    resolveOperation,
  } as unknown as CollaborativeOperationRegistry;

  return {
    transaction,
    prepared,
    apply,
    persistReceipt,
    validatePayload,
    prepareMutation,
    resolveOperation,

    prepare() {
      return prepareCollaborativeMutation(
        transaction,
        context,
        PAYLOAD,
        registry,
      );
    },
  };
}

/* =========================================================
   Growth receipt preparation
========================================================= */

describe("Growth collaborative receipt preparation", () => {
  it("preserves the prepared receipt function", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    expect(typeof prepared.persistReceipt)
      .toBe("function");

    expect(fixture.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("preserves the resource application function", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.apply(fixture.transaction);

    expect(fixture.apply)
      .toHaveBeenCalledWith(
        fixture.transaction,
      );

    expect(fixture.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("persists through the original transaction", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.persistReceipt!(
      fixture.transaction,
    );

    expect(fixture.persistReceipt)
      .toHaveBeenCalledTimes(1);

    expect(fixture.persistReceipt)
      .toHaveBeenCalledWith(
        fixture.transaction,
      );
  });

  it("preserves the original prepared object binding", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.persistReceipt!(
      fixture.transaction,
    );

    expect(
      fixture.persistReceipt.mock.contexts[0],
    ).toBe(fixture.prepared);
  });

  it("returns a frozen prepared contract", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    expect(Object.isFrozen(prepared))
      .toBe(true);
  });

  it("requires receipt persistence for Growth", async () => {
    const fixture = createFixture();

    fixture.prepareMutation.mockResolvedValue({
      outcome: fixture.prepared.outcome,
      apply: fixture.apply,
    });

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it.each([
    null,
    false,
    true,
    123,
    "invalid",
    {},
  ])("rejects invalid receipt functions %#", async (value) => {
    const fixture = createFixture();

    fixture.prepareMutation.mockResolvedValue({
      ...fixture.prepared,
      persistReceipt: value,
    });

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.apply)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Transaction binding and single-use enforcement
========================================================= */

describe("Collaborative receipt transaction binding", () => {
  it("rejects a different transaction", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    expect(() =>
      prepared.persistReceipt!(
        {} as Transaction,
      ),
    ).toThrow(
      "Invalid collaborative receipt persistence.",
    );

    expect(fixture.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("allows the original transaction after a rejected transaction", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    expect(() =>
      prepared.persistReceipt!(
        {} as Transaction,
      ),
    ).toThrow();

    prepared.persistReceipt!(
      fixture.transaction,
    );

    expect(fixture.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects duplicate receipt persistence", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.persistReceipt!(
      fixture.transaction,
    );

    expect(() =>
      prepared.persistReceipt!(
        fixture.transaction,
      ),
    ).toThrow(
      "Invalid collaborative receipt persistence.",
    );

    expect(fixture.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });

  it("consumes the persistence function after failure", async () => {
    const fixture = createFixture();

    fixture.persistReceipt.mockImplementation(
      () => {
        throw new Error(
          "Receipt persistence failed.",
        );
      },
    );

    const prepared = await fixture.prepare();

    expect(() =>
      prepared.persistReceipt!(
        fixture.transaction,
      ),
    ).toThrow(
      "Receipt persistence failed.",
    );

    expect(() =>
      prepared.persistReceipt!(
        fixture.transaction,
      ),
    ).toThrow(
      "Invalid collaborative receipt persistence.",
    );

    expect(fixture.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });

  it("allows fresh preparation for a transaction retry", async () => {
    const first = createFixture();
    const second = createFixture();

    const firstPrepared = await first.prepare();
    const secondPrepared = await second.prepare();

    firstPrepared.persistReceipt!(
      first.transaction,
    );

    secondPrepared.persistReceipt!(
      second.transaction,
    );

    expect(first.persistReceipt)
      .toHaveBeenCalledTimes(1);

    expect(second.persistReceipt)
      .toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Successful no-op preparation
========================================================= */

describe("Growth collaborative no-op preparation", () => {
  it("preserves receipt persistence for unchanged outcomes", async () => {
    const fixture = createFixture();

    fixture.prepareMutation.mockResolvedValue({
      ...fixture.prepared,
      outcome: {
        changed: false,
        change: null,
      },
    });

    const prepared = await fixture.prepare();

    expect(prepared.outcome).toEqual({
      changed: false,
      change: null,
    });

    prepared.persistReceipt!(
      fixture.transaction,
    );

    expect(fixture.persistReceipt)
      .toHaveBeenCalledTimes(1);

    expect(fixture.apply)
      .not.toHaveBeenCalled();
  });

  it("requires a receipt function even for unchanged outcomes", async () => {
    const fixture = createFixture();

    fixture.prepareMutation.mockResolvedValue({
      outcome: {
        changed: false,
        change: null,
      },
      apply: fixture.apply,
    });

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});

/* =========================================================
   Existing module compatibility
========================================================= */

describe("Existing collaborative adapter compatibility", () => {
  const goalContext: CollaborativeMutationContext = {
    ...BASE_CONTEXT,
    resource: {
      ...BASE_CONTEXT.resource,
      module: "goals",
      resourceType: "goal",
      resourceId: "goal-a",
    },
  };

  it("preserves existing adapters without receipt persistence", async () => {
    const fixture = createFixture(goalContext);

    fixture.prepareMutation.mockResolvedValue({
      outcome: fixture.prepared.outcome,
      apply: fixture.apply,
    });

    const prepared = await fixture.prepare();

    expect(prepared.persistReceipt)
      .toBeUndefined();

    prepared.apply(fixture.transaction);

    expect(fixture.apply)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects receipt persistence from non-Growth adapters", async () => {
    const fixture = createFixture(goalContext);

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.persistReceipt)
      .not.toHaveBeenCalled();
  });

  it("rejects invalid prepared outcomes", async () => {
    const fixture = createFixture();

    fixture.prepareMutation.mockResolvedValue({
      ...fixture.prepared,
      outcome: {
        changed: true,
        change: null,
      },
    });

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects missing resource application functions", async () => {
    const fixture = createFixture();

    fixture.prepareMutation.mockResolvedValue({
      outcome: fixture.prepared.outcome,
      persistReceipt: fixture.persistReceipt,
    });

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});
