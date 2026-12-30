import {
  describe,
  it,
  vi,
} from "vitest";

import {
  createServiceContractHarness,
} from "./serviceContractHarness";

vi.mock(
  "../client/relationshipTransportBinding",
  () => ({
    relationshipTransport: vi.fn(),
  }),
);

const actorUserId = "actor-1";

const request = {
  operation: "invitation.sendEmail",
  input: {
    email: "  PERSON@EXAMPLE.COM  ",
  },
} as const;

const response = {
  submitted: true,
  receiptId: "receipt-1",
  expiresAt: "2026-12-31T12:00:00.000Z",
};

describe("Relationship service contract harness", () => {
  it("accepts a valid normalized invitation request", async () => {
    const harness =
      createServiceContractHarness(actorUserId);

    await harness.verify(
      request,
      response,
      true,
    );
  });

  it("rejects an invalid acknowledgement", async () => {
    const harness =
      createServiceContractHarness(actorUserId);

    await harness.verify(
      request,
      {
        ...response,
        submitted: false,
      },
      false,
    );
  });

  it("rejects private recipient information", async () => {
    const harness =
      createServiceContractHarness(actorUserId);

    await harness.verify(
      request,
      {
        ...response,
        recipientUserId: "private-user",
      },
      false,
    );
  });

  it("supports independent sequential requests", async () => {
    const harness =
      createServiceContractHarness(actorUserId);

    await harness.verify(
      request,
      response,
      true,
    );

    await harness.verify(
      request,
      {
        ...response,
        accountExists: true,
      },
      false,
    );

    await harness.verify(
      request,
      response,
      true,
    );
  });
});
