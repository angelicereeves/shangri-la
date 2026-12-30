import { z } from "zod";

import {
  relationshipIdentifierSchema,
  relationshipRecordStatusSchema,
  createRelationshipSchema,
  updateRelationshipSchema,
} from "./connections";

import {
  sendEmailInvitationSchema,
  generateConnectionCodeSchema,
  redeemConnectionCodeSchema,
  connectionCodeInputSchema,
  acceptInvitationSchema,
  resolveInvitationSchema,
} from "./invitations";

import {
  getInvitationSchema,
  listInvitationsSchema,
  getConnectionSchema,
  listConnectionsSchema,
} from "./queries";

import {
  getEmailInvitationReceiptSchema,
  listEmailInvitationReceiptsSchema,
  cancelEmailInvitationReceiptSchema,
} from "./emailInvitationReceipts";

import {
  listResourceDefinitionsSchema,
  listOwnedResourcesSchema,
} from "./resourceDiscovery";

import {
  sharingGrantSelectionSchema,
  updateSharingGrantSchema,
  revokeSharingGrantSchema,
  reshareGrantSchema,
  getSharingGrantSchema,
  listOwnedSharingGrantsSchema,
  bulkSharingSelectionSchema,
} from "./sharing";

import {
  getSharedResourceSchema,
  listSharedResourcesSchema,
} from "./sharedResources";

import {
  collaborativeMutationRequestSchema,
} from "./collaboration";

const relationshipIdSchema = z.object({
  relationshipId: relationshipIdentifierSchema,
}).strict();

const updateRecordSchema = z.object({
  relationshipId: relationshipIdentifierSchema,
  updates: updateRelationshipSchema,
}).strict();

const listRecordsSchema = z.object({
  status: relationshipRecordStatusSchema.optional(),
  limit: z.number().int().min(1).max(50).default(25),
  afterId: relationshipIdentifierSchema.optional(),
}).strict();

const revokeCodeSchema = z.object({
  code: connectionCodeInputSchema,
}).strict();

function operation<
  Name extends string,
  Schema extends z.ZodType,
>(name: Name, schema: Schema) {
  return z.object({
    operation: z.literal(name),
    input: schema,
  }).strict();
}

export const relationshipApiRequestSchema =
  z.discriminatedUnion("operation", [
    operation("record.create", createRelationshipSchema),
    operation("record.update", updateRecordSchema),
    operation("record.archive", relationshipIdSchema),
    operation("record.restore", relationshipIdSchema),
    operation("record.get", relationshipIdSchema),
    operation("record.list", listRecordsSchema),

    operation("invitation.sendEmail", sendEmailInvitationSchema),
    operation("invitation.accept", acceptInvitationSchema),
    operation("invitation.decline", resolveInvitationSchema),
    operation("invitation.cancel", resolveInvitationSchema),
    operation("invitation.get", getInvitationSchema),
    operation("invitation.list", listInvitationsSchema),

    operation("code.generate", generateConnectionCodeSchema),
    operation("code.redeem", redeemConnectionCodeSchema),
    operation("code.revoke", revokeCodeSchema),

    operation("connection.get", getConnectionSchema),
    operation("connection.list", listConnectionsSchema),
    operation("connection.disconnect", getConnectionSchema),

    operation("emailReceipt.get", getEmailInvitationReceiptSchema),
    operation("emailReceipt.list", listEmailInvitationReceiptsSchema),
    operation("emailReceipt.cancel", cancelEmailInvitationReceiptSchema),

    operation("resource.definitions", listResourceDefinitionsSchema),
    operation("resource.listOwned", listOwnedResourcesSchema),

    operation("sharing.create", sharingGrantSelectionSchema),
    operation("sharing.update", updateSharingGrantSchema),
    operation("sharing.revoke", revokeSharingGrantSchema),
    operation("sharing.reshare", reshareGrantSchema),
    operation("sharing.get", getSharingGrantSchema),
    operation("sharing.list", listOwnedSharingGrantsSchema),
    operation("sharing.bulkCreate", bulkSharingSelectionSchema),

    operation("sharedResource.get", getSharedResourceSchema),
    operation("sharedResource.list", listSharedResourcesSchema),

    operation("collaboration.execute", collaborativeMutationRequestSchema),
  ]);

export type RelationshipApiRequestInput =
  z.input<typeof relationshipApiRequestSchema>;

export type RelationshipApiRequest =
  z.output<typeof relationshipApiRequestSchema>;

export type RelationshipApiOperation =
  RelationshipApiRequest["operation"];
