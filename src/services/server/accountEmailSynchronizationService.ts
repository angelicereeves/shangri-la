import "server-only";

import { FieldValue } from "firebase-admin/firestore";

import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import { COLLECTIONS } from "@/config/database";

import { emailSchema } from "@/lib/validation/user";

export class AccountEmailSynchronizationError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "AccountEmailSynchronizationError";
  }
}

export interface AccountEmailSynchronizationResult {
  email: string;
  emailVerified: boolean;
  changed: boolean;
}

/**
 * Synchronize the stored profile email with the
 * authoritative Firebase Authentication account.
 *
 * The UID must originate from trusted authentication.
 * No client-supplied email address is accepted.
 */
export async function synchronizeAccountEmail(
  uid: string
): Promise<AccountEmailSynchronizationResult> {
  const auth = getFirebaseAdminAuth();
  const db = getFirebaseAdminFirestore();

  const profileRef = db
    .collection(COLLECTIONS.USERS)
    .doc(uid);

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(profileRef);

    if (!snapshot.exists) {
      throw new AccountEmailSynchronizationError(
        "The user profile is unavailable."
      );
    }

    const profile = snapshot.data();

    if (!profile || profile.uid !== uid) {
      throw new AccountEmailSynchronizationError(
        "The user profile identity is invalid."
      );
    }

    const account = await auth.getUser(uid);

    if (account.disabled || account.uid !== uid) {
      throw new AccountEmailSynchronizationError(
        "The authentication account is unavailable."
      );
    }

    const email = emailSchema.max(320).parse(account.email);

    if (profile.email === email) {
      return {
        email,
        emailVerified: account.emailVerified,
        changed: false,
      };
    }

    if (!account.emailVerified) {
      throw new AccountEmailSynchronizationError(
        "The new email address must be verified before synchronization."
      );
    }

    transaction.update(profileRef, {
      email,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      email,
      emailVerified: true,
      changed: true,
    };
  });
}
