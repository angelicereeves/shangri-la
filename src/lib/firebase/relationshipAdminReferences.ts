import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipRecordsPath,
  relationshipRecordPath,
  relationshipConnectionPath,
  relationshipConnectionPairPath,
  relationshipInvitationPath,
  emailInvitationReceiptsPath,
  emailInvitationReceiptPath,
  relationshipConnectionCodePath,
  relationshipInvitationPairPath,
  relationshipSharingGrantPath,
  userNotificationsPath,
  userNotificationPath,
  collaborativeMutationReceiptPath,
  collaborativeActivityCollectionPath,
  collaborativeActivityPath,
} from "./relationshipPaths";

export function relationshipRecordsAdminRef(
  ownerUserId: string,
) {
  return getFirebaseAdminFirestore().collection(
    relationshipRecordsPath(ownerUserId),
  );
}

export function relationshipRecordAdminRef(
  ownerUserId: string,
  relationshipId: string,
) {
  return getFirebaseAdminFirestore().doc(
    relationshipRecordPath(
      ownerUserId,
      relationshipId,
    ),
  );
}

export function relationshipConnectionAdminRef(
  connectionId: string,
) {
  return getFirebaseAdminFirestore().doc(
    relationshipConnectionPath(connectionId),
  );
}

export function relationshipConnectionPairAdminRef(
  pairId: string,
) {
  return getFirebaseAdminFirestore().doc(
    relationshipConnectionPairPath(pairId),
  );
}

export function relationshipInvitationAdminRef(
  invitationId: string,
) {
  return getFirebaseAdminFirestore().doc(
    relationshipInvitationPath(invitationId),
  );
}

export function relationshipSharingGrantAdminRef(
  grantId: string,
) {
  return getFirebaseAdminFirestore().doc(
    relationshipSharingGrantPath(grantId),
  );
}

export function userNotificationsAdminRef(
  userId: string,
) {
  return getFirebaseAdminFirestore().collection(
    userNotificationsPath(userId),
  );
}

export function userNotificationAdminRef(
  userId: string,
  notificationId: string,
) {
  return getFirebaseAdminFirestore().doc(
    userNotificationPath(
      userId,
      notificationId,
    ),
  );
}


export function relationshipConnectionCodeAdminRef(
  codeDigest: string,
) {
  return getFirebaseAdminFirestore().doc(
    relationshipConnectionCodePath(codeDigest),
  );
}

export function relationshipInvitationPairAdminRef(
  pairId: string,
) {
  return getFirebaseAdminFirestore().doc(
    relationshipInvitationPairPath(pairId),
  );
}


export function emailInvitationReceiptsAdminRef(
  ownerUserId: string,
) {
  return getFirebaseAdminFirestore().collection(
    emailInvitationReceiptsPath(ownerUserId),
  );
}

export function emailInvitationReceiptAdminRef(
  ownerUserId: string,
  receiptId: string,
) {
  return getFirebaseAdminFirestore().doc(
    emailInvitationReceiptPath(
      ownerUserId,
      receiptId,
    ),
  );
}

export function collaborativeMutationReceiptAdminRef(
  receiptId: string,
) {
  return getFirebaseAdminFirestore().doc(
    collaborativeMutationReceiptPath(receiptId),
  );
}


export function collaborativeActivityCollectionAdminRef(
  ownerUserId: string,
) {
  return getFirebaseAdminFirestore().collection(
    collaborativeActivityCollectionPath(ownerUserId),
  );
}

export function collaborativeActivityAdminRef(
  ownerUserId: string,
  activityId: string,
) {
  return getFirebaseAdminFirestore().doc(
    collaborativeActivityPath(
      ownerUserId,
      activityId,
    ),
  );
}
