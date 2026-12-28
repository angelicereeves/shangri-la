import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

export const RELATIONSHIP_COLLECTIONS = {
  COLLABORATIVE_ACTIVITY:
    "collaborativeActivity",
  COLLABORATIVE_MUTATION_RECEIPTS:
    "relationshipCollaborativeMutationReceipts",
  RECORDS: "relationships",
  CONNECTIONS: "relationshipConnections",
  INVITATIONS: "relationshipInvitations",
  EMAIL_INVITATION_RECEIPTS:
    "relationshipEmailInvitationReceipts",
  CONNECTION_CODES: "relationshipConnectionCodes",
  INVITATION_PAIRS: "relationshipInvitationPairs",
  CONNECTION_PAIRS: "relationshipConnectionPairs",
  SHARING_GRANTS: "relationshipSharingGrants",
  NOTIFICATIONS: "notifications",
} as const;

function identifier(value: string): string {
  return relationshipIdentifierSchema.parse(value);
}

export function relationshipRecordsPath(
  ownerUserId: string,
): string {
  return [
    "users",
    identifier(ownerUserId),
    RELATIONSHIP_COLLECTIONS.RECORDS,
  ].join("/");
}

export function relationshipRecordPath(
  ownerUserId: string,
  relationshipId: string,
): string {
  return [
    relationshipRecordsPath(ownerUserId),
    identifier(relationshipId),
  ].join("/");
}

export function relationshipConnectionPath(
  connectionId: string,
): string {
  return [
    RELATIONSHIP_COLLECTIONS.CONNECTIONS,
    identifier(connectionId),
  ].join("/");
}

export function relationshipInvitationPath(
  invitationId: string,
): string {
  return [
    RELATIONSHIP_COLLECTIONS.INVITATIONS,
    identifier(invitationId),
  ].join("/");
}

export function relationshipConnectionPairPath(
  pairId: string,
): string {
  return [
    RELATIONSHIP_COLLECTIONS.CONNECTION_PAIRS,
    identifier(pairId),
  ].join("/");
}

export function relationshipSharingGrantPath(
  grantId: string,
): string {
  return [
    RELATIONSHIP_COLLECTIONS.SHARING_GRANTS,
    identifier(grantId),
  ].join("/");
}

export function userNotificationsPath(
  userId: string,
): string {
  return [
    "users",
    identifier(userId),
    RELATIONSHIP_COLLECTIONS.NOTIFICATIONS,
  ].join("/");
}

export function userNotificationPath(
  userId: string,
  notificationId: string,
): string {
  return [
    userNotificationsPath(userId),
    identifier(notificationId),
  ].join("/");
}


export function relationshipConnectionCodePath(
  codeDigest: string,
): string {
  return [
    RELATIONSHIP_COLLECTIONS.CONNECTION_CODES,
    identifier(codeDigest),
  ].join("/");
}

export function relationshipInvitationPairPath(
  pairId: string,
): string {
  return [
    RELATIONSHIP_COLLECTIONS.INVITATION_PAIRS,
    identifier(pairId),
  ].join("/");
}


export function emailInvitationReceiptsPath(
  ownerUserId: string,
): string {
  return [
    "users",
    identifier(ownerUserId),
    RELATIONSHIP_COLLECTIONS.EMAIL_INVITATION_RECEIPTS,
  ].join("/");
}

export function emailInvitationReceiptPath(
  ownerUserId: string,
  receiptId: string,
): string {
  return [
    emailInvitationReceiptsPath(ownerUserId),
    identifier(receiptId),
  ].join("/");
}


export function collaborativeMutationReceiptPath(
  receiptId: string,
): string {
  return `${RELATIONSHIP_COLLECTIONS.COLLABORATIVE_MUTATION_RECEIPTS}/${identifier(receiptId)}`;
}


export function collaborativeActivityCollectionPath(
  ownerUserId: string,
): string {
  return `users/${identifier(ownerUserId)}/${RELATIONSHIP_COLLECTIONS.COLLABORATIVE_ACTIVITY}`;
}

export function collaborativeActivityPath(
  ownerUserId: string,
  activityId: string,
): string {
  return `${collaborativeActivityCollectionPath(ownerUserId)}/${identifier(activityId)}`;
}
