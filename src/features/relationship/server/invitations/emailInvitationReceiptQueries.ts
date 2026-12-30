import "server-only";

import {
  emailInvitationReceiptAdminRef,
  emailInvitationReceiptsAdminRef,
  relationshipInvitationAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import type {
  EmailInvitationReceipt,
  EmailInvitationReceiptView,
} from "@/types/relationship/emailInvitationReceipts";

import type {
  RelationshipPage,
} from "@/types/relationship/views";

import {
  getEmailInvitationReceiptSchema,
  listEmailInvitationReceiptsSchema,
} from "@/lib/validation/relationship/emailInvitationReceipts";

import {
  assertRelationshipRevocationAccount,
} from "../identity/revocationIdentity";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  parseStoredInvitation,
} from "./invitationIntegrity";

import {
  parseStoredEmailInvitationReceipt,
  projectEmailInvitationReceipt,
} from "./emailInvitationReceiptPolicy";

async function projectStoredReceipt(
  receipt: EmailInvitationReceipt,
  actorUserId: string,
  now: string,
): Promise<EmailInvitationReceiptView> {
  const invitation =
    receipt.invitationId === null
      ? null
      : parseStoredInvitation(
          (
            await relationshipInvitationAdminRef(
              receipt.invitationId,
            ).get()
          ).data(),
          receipt.invitationId,
        );

  return projectEmailInvitationReceipt(
    receipt,
    invitation,
    actorUserId,
    now,
  );
}

export async function getOwnedEmailInvitationReceipt(
  actorUserId: string,
  input: unknown,
): Promise<EmailInvitationReceiptView> {
  const request =
    getEmailInvitationReceiptSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const snapshot =
    await emailInvitationReceiptAdminRef(
      actorUserId,
      request.receiptId,
    ).get();

  if (!snapshot.exists) {
    throw new RelationshipDomainError("NOT_FOUND");
  }

  const receipt =
    parseStoredEmailInvitationReceipt(
      snapshot.data(),
      actorUserId,
      request.receiptId,
    );

  return projectStoredReceipt(
    receipt,
    actorUserId,
    new Date().toISOString(),
  );
}

export async function listOwnedEmailInvitationReceipts(
  actorUserId: string,
  input: unknown,
): Promise<
  RelationshipPage<EmailInvitationReceiptView>
> {
  const request =
    listEmailInvitationReceiptsSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  let query =
    emailInvitationReceiptsAdminRef(actorUserId)
      .orderBy("__name__");

  if (request.afterId !== undefined) {
    query = query.startAfter(request.afterId);
  }

  const snapshot = await query
    .limit(request.limit + 1)
    .get();

  const page = snapshot.docs.slice(
    0,
    request.limit,
  );

  const now = new Date().toISOString();

  const items = await Promise.all(
    page.map((document) =>
      projectStoredReceipt(
        parseStoredEmailInvitationReceipt(
          document.data(),
          actorUserId,
          document.id,
        ),
        actorUserId,
        now,
      ),
    ),
  );

  return {
    items,
    nextCursor:
      snapshot.docs.length > request.limit &&
      page.length > 0
        ? page[page.length - 1].id
        : null,
  };
}
