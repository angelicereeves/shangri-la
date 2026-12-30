import type { z } from "zod";

import type {
  RelationshipApiOperation,
  RelationshipApiRequest,
  RelationshipApiRequestInput,
} from "@/lib/validation/relationship/api";

import {
  relationshipRecordResultSchema,
  activeRelationshipResultSchema,
  archivedRelationshipResultSchema,
  relationshipListResultSchema,
} from "@/lib/validation/relationship/recordResponses";

import {
  relationshipInvitationViewSchema,
  relationshipInvitationListResultSchema,
  emailInvitationSubmissionResultSchema,
  acceptedConnectionResultSchema,
  declinedInvitationResultSchema,
  cancelledInvitationResultSchema,
  generatedConnectionCodeResultSchema,
  redeemedConnectionCodeResultSchema,
  revokedConnectionCodeResultSchema,
  relationshipConnectionViewSchema,
  relationshipConnectionListResultSchema,
  disconnectedConnectionResultSchema,
  emailInvitationReceiptViewSchema,
  emailInvitationReceiptListResultSchema,
} from "@/lib/validation/relationship/connectionResponses";

import {
  resourceDefinitionsResultSchema,
  ownedResourcesResultSchema,
} from "@/lib/validation/relationship/resourceDiscovery";

import {
  createdSharingGrantResultSchema,
  updatedSharingGrantResultSchema,
  revokedSharingGrantResultSchema,
  resharedSharingGrantResultSchema,
  sharingGrantResultSchema,
  sharingGrantListResultSchema,
  bulkSharingResultSchema,
} from "@/lib/validation/relationship/sharingResponses";

import {
  sharedResourceViewSchema,
  sharedResourcePageSchema,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  collaborativeMutationResultSchema,
} from "@/lib/validation/relationship/collaboration";

const cancelledEmailReceiptResultSchema =
  emailInvitationReceiptViewSchema.refine(
    (receipt) =>
      receipt.status === "cancelled" ||
      receipt.status === "expired",
    {
      path: ["status"],
      message: "Expected a cancelled or expired email invitation receipt.",
    },
  );

export const relationshipResponseSchemas = Object.freeze({
  "record.create": activeRelationshipResultSchema,
  "record.update": activeRelationshipResultSchema,
  "record.archive": archivedRelationshipResultSchema,
  "record.restore": activeRelationshipResultSchema,
  "record.get": relationshipRecordResultSchema,
  "record.list": relationshipListResultSchema,

  "invitation.sendEmail": emailInvitationSubmissionResultSchema,
  "invitation.accept": acceptedConnectionResultSchema,
  "invitation.decline": declinedInvitationResultSchema,
  "invitation.cancel": cancelledInvitationResultSchema,
  "invitation.get": relationshipInvitationViewSchema,
  "invitation.list": relationshipInvitationListResultSchema,

  "code.generate": generatedConnectionCodeResultSchema,
  "code.redeem": redeemedConnectionCodeResultSchema,
  "code.revoke": revokedConnectionCodeResultSchema,

  "connection.get": relationshipConnectionViewSchema,
  "connection.list": relationshipConnectionListResultSchema,
  "connection.disconnect": disconnectedConnectionResultSchema,

  "emailReceipt.get": emailInvitationReceiptViewSchema,
  "emailReceipt.list": emailInvitationReceiptListResultSchema,
  "emailReceipt.cancel": cancelledEmailReceiptResultSchema,

  "resource.definitions": resourceDefinitionsResultSchema,
  "resource.listOwned": ownedResourcesResultSchema,

  "sharing.create": createdSharingGrantResultSchema,
  "sharing.update": updatedSharingGrantResultSchema,
  "sharing.revoke": revokedSharingGrantResultSchema,
  "sharing.reshare": resharedSharingGrantResultSchema,
  "sharing.get": sharingGrantResultSchema,
  "sharing.list": sharingGrantListResultSchema,
  "sharing.bulkCreate": bulkSharingResultSchema,

  "sharedResource.get": sharedResourceViewSchema,
  "sharedResource.list": sharedResourcePageSchema,

  "collaboration.execute": collaborativeMutationResultSchema,
} as const satisfies Record<
  RelationshipApiOperation,
  z.ZodType
>);

export type RelationshipResponseRegistry =
  typeof relationshipResponseSchemas;

export type RelationshipOperationResult<
  Operation extends RelationshipApiOperation,
> = z.output<RelationshipResponseRegistry[Operation]>;

export type RelationshipOperationInput<
  Operation extends RelationshipApiOperation,
> = Extract<
  RelationshipApiRequestInput,
  { operation: Operation }
>["input"];

export type RelationshipParsedOperationInput<
  Operation extends RelationshipApiOperation,
> = Extract<
  RelationshipApiRequest,
  { operation: Operation }
>["input"];

export function getRelationshipResponseSchema<
  Operation extends RelationshipApiOperation,
>(
  operation: Operation,
): RelationshipResponseRegistry[Operation] {
  return relationshipResponseSchemas[operation];
}
