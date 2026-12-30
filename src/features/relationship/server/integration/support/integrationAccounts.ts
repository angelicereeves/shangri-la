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

export async function createConnectedAccounts(
  owner: TestAccount,
  recipient: TestAccount,
) {
  assertRelationshipIntegrationEnvironment();

  const {
    acceptReceivedInvitation,
  } = await import("../../connections/acceptConnection");

  const {
    relationshipInvitationAdminRef,
    relationshipConnectionAdminRef,
    relationshipRecordAdminRef,
  } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  const submission = await submitInvitation(
    owner,
    recipient,
  );

  const invitationId = requireInvitationId(
    submission.invitationId,
  );

  const accepted = await acceptReceivedInvitation(
    recipient.uid,
    { invitationId },
  );

  const invitationSnapshot =
    await relationshipInvitationAdminRef(
      invitationId,
    ).get();

  const invitation = invitationSnapshot.data();

  if (
    !invitation ||
    invitation.status !== "accepted" ||
    invitation.senderUserId !== owner.uid ||
    invitation.recipientUserId !== recipient.uid ||
    invitation.connectionId !== accepted.connectionId ||
    typeof invitation.senderRelationshipId !== "string" ||
    invitation.recipientRelationshipId !==
      accepted.relationshipId
  ) {
    throw new Error(
      "Invalid accepted integration invitation.",
    );
  }

  const ownerRelationshipId =
    invitation.senderRelationshipId;

  const [
    connectionSnapshot,
    ownerRecordSnapshot,
    recipientRecordSnapshot,
  ] = await Promise.all([
    relationshipConnectionAdminRef(
      accepted.connectionId,
    ).get(),

    relationshipRecordAdminRef(
      owner.uid,
      ownerRelationshipId,
    ).get(),

    relationshipRecordAdminRef(
      recipient.uid,
      accepted.relationshipId,
    ).get(),
  ]);

  if (
    connectionSnapshot.data()?.status !== "connected" ||
    ownerRecordSnapshot.data()?.connectionId !==
      accepted.connectionId ||
    recipientRecordSnapshot.data()?.connectionId !==
      accepted.connectionId
  ) {
    throw new Error(
      "Invalid mutual integration connection.",
    );
  }

  return {
    invitationId,
    connectionId: accepted.connectionId,
    relationshipId: ownerRelationshipId,
    recipientRelationshipId: accepted.relationshipId,
  };
}
