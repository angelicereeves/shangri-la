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
  emailInvitationReceiptAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  sendEmailInvitation,
} from "../../invitations/invitationMutations";

export interface TestAccount {
  uid: string;
  email: string;
}

export function assertRelationshipIntegrationEnvironment(): void {
  if (
    process.env.GCLOUD_PROJECT !==
      "demo-shangri-la-relationship" ||
    process.env.FIRESTORE_EMULATOR_HOST !==
      "127.0.0.1:8185" ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !==
      "127.0.0.1:9199"
  ) {
    throw new Error(
      "Unsafe Firebase configuration for Relationship integration tests.",
    );
  }
}

export async function createAccount(
  allowsRequests = true,
): Promise<TestAccount> {
  assertRelationshipIntegrationEnvironment();

  const uid = randomUUID();
  const email = `${uid}@example.com`;

  await getFirebaseAdminAuth().createUser({
    uid,
    email,
    emailVerified: true,
    disabled: false,
    displayName: "Integration Test Account",
  });

  const reference =
    getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS)
      .doc(uid);

  await reference.set({
    uid,
    email,
    displayName: "Integration Test Account",
  });

  await reference
    .collection(COLLECTIONS.PREFERENCES)
    .doc(DOCUMENTS.GENERAL_PREFERENCES)
    .set({
      privacy: {
        allowConnectionRequests: allowsRequests,
      },
    });

  return { uid, email };
}

export async function submitInvitation(
  sender: TestAccount,
  recipient: TestAccount,
) {
  assertRelationshipIntegrationEnvironment();

  const result = await sendEmailInvitation(
    sender.uid,
    {
      email: recipient.email,
      relationshipId: null,
    },
  );

  const snapshot =
    await emailInvitationReceiptAdminRef(
      sender.uid,
      result.receiptId,
    ).get();

  const invitationId =
    snapshot.data()?.invitationId as string | null;

  return {
    ...result,
    invitationId,
  };
}

export function requireInvitationId(
  value: string | null,
): string {
  if (!value) {
    throw new Error(
      "Expected an authoritative invitation.",
    );
  }

  return value;
}
