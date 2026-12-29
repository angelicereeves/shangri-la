import "server-only";

import {
  relationshipApiRequestSchema,
} from "@/lib/validation/relationship/api";

import {
  createRelationshipRecord,
  updateOwnedRelationship,
  archiveOwnedRelationship,
  restoreOwnedRelationship,
} from "../records/recordMutations";

import {
  getOwnedRelationship,
  listOwnedRelationships,
} from "../records/recordQueries";

import {
  sendEmailInvitation,
  declineReceivedInvitation,
  cancelOwnedInvitation,
} from "../invitations/invitationMutations";

import {
  getOwnedInvitation,
  listOwnedInvitations,
} from "../invitations/invitationQueries";

import {
  generateOwnedConnectionCode,
  redeemOwnedConnectionCode,
  revokeOwnedConnectionCode,
} from "../invitations/connectionCodeMutations";

import {
  acceptReceivedInvitation,
} from "../connections/acceptConnection";

import {
  getOwnedConnection,
  listOwnedConnections,
} from "../connections/connectionQueries";

import {
  disconnectOwnedConnection,
} from "../connections/disconnectConnection";

import {
  getOwnedEmailInvitationReceipt,
  listOwnedEmailInvitationReceipts,
} from "../invitations/emailInvitationReceiptQueries";

import {
  cancelOwnedEmailInvitationReceipt,
} from "../invitations/emailInvitationReceiptMutations";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  listResourceDefinitions,
  listOwnedResources,
} from "../resources/resourceDiscoveryQueries";

import {
  createOwnedSharingGrant,
  updateOwnedSharingGrant,
  revokeOwnedSharingGrant,
  reshareOwnedGrant,
} from "../sharing/sharingGrantMutations";

import {
  getOwnedSharingGrant,
  listOwnedSharingGrants,
} from "../sharing/sharingGrantQueries";

import {
  createBulkSharingGrants,
} from "../sharing/bulkSharingMutations";

import {
  createProductionRelationshipRegistries,
} from "../resources/productionRegistry";

import {
  getSharedResource,
} from "../access/sharedResourceQueries";

import {
  listSharedResources,
} from "../access/sharedResourceListing";

import {
  executeCollaborativeMutation,
} from "../collaboration/executeCollaborativeMutation";

export async function executeRelationshipOperation(
  actorUserId: string,
  input: unknown,
) {
  const request =
    relationshipApiRequestSchema.parse(input);

  switch (request.operation) {
    case "record.create":
      await resolveRelationshipAccount(actorUserId);
      return createRelationshipRecord(
        actorUserId,
        request.input,
      );

    case "record.update":
      await resolveRelationshipAccount(actorUserId);
      return updateOwnedRelationship(
        actorUserId,
        request.input.relationshipId,
        request.input.updates,
      );

    case "record.archive":
      await resolveRelationshipAccount(actorUserId);
      return archiveOwnedRelationship(
        actorUserId,
        request.input.relationshipId,
      );

    case "record.restore":
      await resolveRelationshipAccount(actorUserId);
      return restoreOwnedRelationship(
        actorUserId,
        request.input.relationshipId,
      );

    case "record.get":
      await resolveRelationshipAccount(actorUserId);
      return getOwnedRelationship(
        actorUserId,
        request.input.relationshipId,
      );

    case "record.list":
      await resolveRelationshipAccount(actorUserId);
      return listOwnedRelationships(
        actorUserId,
        request.input,
      );

    case "invitation.sendEmail":
      return sendEmailInvitation(actorUserId, request.input);

    case "invitation.accept":
      return acceptReceivedInvitation(actorUserId, request.input);

    case "invitation.decline":
      return declineReceivedInvitation(actorUserId, request.input);

    case "invitation.cancel":
      return cancelOwnedInvitation(actorUserId, request.input);

    case "invitation.get":
      return getOwnedInvitation(actorUserId, request.input);

    case "invitation.list":
      return listOwnedInvitations(actorUserId, request.input);

    case "code.generate":
      return generateOwnedConnectionCode(actorUserId, request.input);

    case "code.redeem":
      return redeemOwnedConnectionCode(actorUserId, request.input);

    case "code.revoke":
      return revokeOwnedConnectionCode(
        actorUserId,
        request.input.code,
      );

    case "connection.get":
      return getOwnedConnection(actorUserId, request.input);

    case "connection.list":
      return listOwnedConnections(actorUserId, request.input);

    case "connection.disconnect":
      return disconnectOwnedConnection(actorUserId, request.input);

    case "emailReceipt.get":
      return getOwnedEmailInvitationReceipt(actorUserId, request.input);

    case "emailReceipt.list":
      return listOwnedEmailInvitationReceipts(actorUserId, request.input);

    case "emailReceipt.cancel":
      return cancelOwnedEmailInvitationReceipt(actorUserId, request.input);

    case "resource.definitions":
      return listResourceDefinitions(actorUserId, request.input);

    case "resource.listOwned":
      return listOwnedResources(actorUserId, request.input);

    case "sharing.create":
      return createOwnedSharingGrant(
        actorUserId,
        request.input,
        createProductionRelationshipRegistries().resources,
      );

    case "sharing.update":
      return updateOwnedSharingGrant(
        actorUserId,
        request.input,
        createProductionRelationshipRegistries().resources,
      );

    case "sharing.revoke":
      return revokeOwnedSharingGrant(
        actorUserId,
        request.input,
      );

    case "sharing.reshare":
      return reshareOwnedGrant(
        actorUserId,
        request.input,
        createProductionRelationshipRegistries().resources,
      );

    case "sharing.get":
      return getOwnedSharingGrant(
        actorUserId,
        request.input,
      );

    case "sharing.list":
      return listOwnedSharingGrants(
        actorUserId,
        request.input,
      );

    case "sharing.bulkCreate":
      return createBulkSharingGrants(
        actorUserId,
        request.input,
        createProductionRelationshipRegistries().resources,
      );

    case "sharedResource.get":
      return getSharedResource(
        actorUserId,
        request.input,
        createProductionRelationshipRegistries().resources,
      );

    case "sharedResource.list":
      return listSharedResources(
        actorUserId,
        request.input,
        createProductionRelationshipRegistries().resources,
      );

    case "collaboration.execute":
      return executeCollaborativeMutation(
        actorUserId,
        request.input,
        createProductionRelationshipRegistries(),
      );

    default: {
      const exhaustive: never = request;
      return exhaustive;
    }
  }
}
