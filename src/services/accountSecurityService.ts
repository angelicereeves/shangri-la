import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  verifyBeforeUpdateEmail,
} from "firebase/auth";

import type { User } from "firebase/auth";

import { auth } from "@/lib/firebase/client";

import {
  currentPasswordSchema,
  changePasswordSchema,
  changeEmailSchema,
  type ChangePasswordInput,
  type ChangeEmailInput,
} from "@/lib/validation/auth";

/* =========================================================
   Account security safeguards
========================================================= */

function requireCurrentUser(
  expectedUid: string
): User {
  const user = auth.currentUser;

  if (!user || user.uid !== expectedUid) {
    throw new Error(
      "Your authentication session has changed."
    );
  }

  return user;
}

function assertCurrentSession(
  expectedUser: User
): void {
  if (
    auth.currentUser !== expectedUser ||
    auth.currentUser?.uid !== expectedUser.uid
  ) {
    throw new Error(
      "Your authentication session has changed."
    );
  }
}

/* =========================================================
   Password reauthentication
========================================================= */

async function reauthenticateUser(
  user: User,
  currentPassword: string
): Promise<void> {
  const password =
    currentPasswordSchema.parse(currentPassword);

  assertCurrentSession(user);

  if (!user.email) {
    throw new Error(
      "This account does not have an email address."
    );
  }

  const supportsPassword = user.providerData.some(
    (provider) =>
      provider.providerId ===
      EmailAuthProvider.PROVIDER_ID
  );

  if (!supportsPassword) {
    throw new Error(
      "Password authentication is unavailable for this account."
    );
  }

  const credential = EmailAuthProvider.credential(
    user.email,
    password
  );

  await reauthenticateWithCredential(
    user,
    credential
  );

  assertCurrentSession(user);
}

/**
 * Confirm the current user's password before
 * performing a sensitive account operation.
 */
export async function confirmAccountPassword(
  expectedUid: string,
  currentPassword: string
): Promise<void> {
  const user = requireCurrentUser(expectedUid);

  await reauthenticateUser(
    user,
    currentPassword
  );
}

/* =========================================================
   Change account password
========================================================= */

export async function changeAccountPassword(
  expectedUid: string,
  input: ChangePasswordInput
): Promise<void> {
  const validated =
    changePasswordSchema.parse(input);

  const user = requireCurrentUser(expectedUid);

  await reauthenticateUser(
    user,
    validated.currentPassword
  );

  assertCurrentSession(user);

  await updatePassword(
    user,
    validated.newPassword
  );
}

/* =========================================================
   Verified email changes
========================================================= */

/**
 * Request a verified change to the account email.
 *
 * Firebase Authentication retains the existing email
 * until the recipient completes verification.
 */
export async function requestAccountEmailChange(
  expectedUid: string,
  input: ChangeEmailInput
): Promise<void> {
  const validated =
    changeEmailSchema.parse(input);

  const user = requireCurrentUser(expectedUid);

  if (!user.email) {
    throw new Error(
      "This account does not have an email address."
    );
  }

  if (
    user.email.toLowerCase() ===
    validated.newEmail.toLowerCase()
  ) {
    throw new Error(
      "Please enter a different email address."
    );
  }

  await reauthenticateUser(
    user,
    validated.currentPassword
  );

  assertCurrentSession(user);

  await verifyBeforeUpdateEmail(
    user,
    validated.newEmail
  );
}
