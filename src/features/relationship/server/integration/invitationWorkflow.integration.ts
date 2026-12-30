import {
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { randomUUID } from "node:crypto";

import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import {
  getRelationshipContextualResponseSchema,
} from "../../client/relationshipContextualResponseRegistry";

import type {
  RelationshipApiRequestInput,
} from "@/types/relationship/api";

import {
  executeRelationshipOperation,
} from "../api/executeRelationshipOperation";

import {
  createRelationshipRecord,
} from "../records/recordMutations";

import {
  listOwnedInvitations,
} from "../invitations/invitationQueries";

interface TestAccount {
  uid: string;
  email: string;
}

async function createAccount(): Promise<TestAccount> {
  const uid = randomUUID();
  const email = `${uid}@example.com`;

  await getFirebaseAdminAuth().createUser({
    uid,
    email,
    emailVerified: true,
    disabled: false,
    displayName: "Invitation Integration Account",
  });

  const user = getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(uid);

  await user.set({
    uid,
    email,
    displayName: "Invitation Integration Account",
  });

  await user
    .collection(COLLECTIONS.PREFERENCES)
    .doc(DOCUMENTS.GENERAL_PREFERENCES)
    .set({
      privacy: {
        allowConnectionRequests: true,
      },
    });

  return { uid, email };
}

async function executeFrontendRequest(
  actorUserId: string,
  request: RelationshipApiRequestInput,
) {
  const parsed =
    relationshipApiRequestSchema.parse(request);

  const result =
    await executeRelationshipOperation(
      actorUserId,
      parsed,
    );

  const schema =
    getRelationshipContextualResponseSchema(
      parsed.operation,
      parsed.input as never,
      actorUserId,
    );

  const validated = schema.safeParse(result);

  expect(validated.success).toBe(true);

  return result;
}

beforeAll(() => {
  expect(
    process.env.FIRESTORE_EMULATOR_HOST,
  ).toBe("127.0.0.1:8185");

  expect(
    process.env.FIREBASE_AUTH_EMULATOR_HOST,
  ).toBe("127.0.0.1:9199");
});

describe("invitation frontend-to-backend workflow", () => {
  it("refreshes pending email invitations in both visibility-safe directions", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    const submission = await executeFrontendRequest(
      sender.uid,
      {
        operation: "invitation.sendEmail",
        input: {
          email: recipient.email,
          relationshipId: null,
        },
      },
    ) as { receiptId: string };

    expect(submission.receiptId).toEqual(
      expect.any(String),
    );

    const outgoing = await listOwnedInvitations(
      sender.uid,
      { direction: "outgoing", limit: 25 },
    );

    expect(outgoing.items).toHaveLength(1);
    expect(outgoing.items[0]).toMatchObject({
      direction: "outgoing",
      method: "email",
      status: "pending",
      participant: null,
    });

    const incoming = await listOwnedInvitations(
      recipient.uid,
      { direction: "incoming", limit: 25 },
    );

    expect(incoming.items).toHaveLength(1);
    expect(incoming.items[0]).toMatchObject({
      direction: "incoming",
      method: "email",
      status: "pending",
    });
  });

  it("generates a code for an independent relationship through the API contract", async () => {
    const owner = await createAccount();
    const relationship = await createRelationshipRecord(
      owner.uid,
      {
        name: "Code target",
        category: "friendship",
      },
    );

    const result = await executeFrontendRequest(
      owner.uid,
      {
        operation: "code.generate",
        input: {
          relationshipId: relationship.id,
        },
      },
    ) as { code: string; expiresAt: string };

    expect(result.code).toMatch(/^[A-F0-9]{32}$/);
    expect(Date.parse(result.expiresAt)).toBeGreaterThan(
      Date.now(),
    );
  });

  it("rejects a duplicate pending email invitation without replacing the first", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    await executeFrontendRequest(sender.uid, {
      operation: "invitation.sendEmail",
      input: { email: recipient.email },
    });

    await expect(
      executeRelationshipOperation(sender.uid, {
        operation: "invitation.sendEmail",
        input: { email: recipient.email },
      }),
    ).rejects.toMatchObject({
      code: "CONNECTION_UNAVAILABLE",
    });
  });
});
